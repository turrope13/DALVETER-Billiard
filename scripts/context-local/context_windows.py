"""Experimental fixed-volume NTFS backend. No path-based child opens.
Validation on real Windows, especially namespace races, is required before adoption.
"""
import ctypes as C
from contextlib import contextmanager, ExitStack, closing
import os
from pathlib import Path, PureWindowsPath
import re
import secrets
import sqlite3
import struct
from context_index import MARKER, SENSITIVE, MAX_FILE, MAX_FILES, MAX_SNIPPET

MAX_SOURCE_TOTAL = 16 * 1024 * 1024
MAX_DB = 64 * 1024 * 1024
MAX_ENTRIES = 4096
MAX_DIR_BUFFER = 65536

def check_name(name):
    if (not name or name in (".", "..") or name[-1] in ". " or
            any(ord(c) < 32 or c in '\\/:*?"<>|' for c in name) or
            len(name.encode("utf-16-le")) > 510 or
            re.fullmatch(r"(?i)(?:CON|PRN|AUX|NUL|COM[0-9¹²³]|LPT[0-9¹²³])",
                         name.split(".")[0].rstrip(" "))):
        raise ValueError("unsafe Windows name")
    return name

def path_parts(path):
    p = PureWindowsPath(path)
    if not re.fullmatch(r"[a-zA-Z]:\\", p.anchor):
        raise ValueError("only absolute local drive-letter paths are supported")
    return p.anchor, [check_name(name) for name in p.parts[1:]]

def absolute(path):
    path = Path(path)
    if bool(path.drive) != bool(path.root):
        raise ValueError("drive/root-relative path not supported")
    if ".." in path.parts:
        raise ValueError("parent traversal not supported")
    p = path.absolute()
    path_parts(p)
    return p

# Fixed-width native ABI structures are platform-independent for the same
# pointer width. Keeping these two available on Linux permits marshalling tests;
# native functions themselves are still loaded only on Windows.
class IO_STATUS_BLOCK(C.Structure):
    _fields_ = [("StatusOrPointer", C.c_void_p), ("Information", C.c_size_t)]

class RENAME_INFO(C.Structure):
    # Native FILE_RENAME_INFORMATION: the first field is the
    # ReplaceIfExists BOOLEAN / Flags ULONG union; zero disables replacement.
    _fields_ = [("Flags", C.c_uint32), ("RootDirectory", C.c_void_p),
                ("FileNameLength", C.c_uint32), ("FileName", C.c_uint16*1)]

def _same_parent_rename_buffer(name):
    check_name(name)
    encoded = name.encode("utf-16-le")
    offset = RENAME_INFO.FileName.offset
    # Native API's documented size requirement is sizeof(struct) plus
    # FileNameLength, not merely FIELD_OFFSET + bytes. Zero-filled padding.
    buf = C.create_string_buffer(C.sizeof(RENAME_INFO) + len(encoded))
    info = RENAME_INFO.from_buffer(buf)
    info.Flags = 0
    info.RootDirectory = None
    info.FileNameLength = len(encoded)
    C.memmove(C.addressof(buf)+offset, encoded, len(encoded))
    return buf

if os.name == "nt":
    K = C.WinDLL("kernel32", use_last_error=True)
    N = C.WinDLL("ntdll", use_last_error=True)
    A = C.WinDLL("advapi32", use_last_error=True)
    U32, U16, P, I32 = C.c_uint32, C.c_uint16, C.c_void_p, C.c_int32

    class UNICODE_STRING(C.Structure):
        _fields_ = [("Length", U16), ("MaximumLength", U16), ("Buffer", P)]
    class OBJECT_ATTRIBUTES(C.Structure):
        _fields_ = [("Length", U32), ("RootDirectory", P),
                    ("ObjectName", C.POINTER(UNICODE_STRING)), ("Attributes", U32),
                    ("SecurityDescriptor", P), ("SecurityQualityOfService", P)]
    class BY_HANDLE_FILE_INFORMATION(C.Structure):
        _fields_ = [("Attributes", U32), ("Times", U32*6), ("Volume", U32),
                    ("SizeHigh", U32), ("SizeLow", U32), ("Links", U32),
                    ("IndexHigh", U32), ("IndexLow", U32)]
    def bind(dll, name, args, restype=I32):
        fn = getattr(dll, name)
        fn.argtypes = args
        fn.restype = restype
        return fn
    nt_create = bind(N, "NtCreateFile", [C.POINTER(P), U32, C.POINTER(OBJECT_ATTRIBUTES),
                     C.POINTER(IO_STATUS_BLOCK), P, U32, U32, U32, U32, P, U32])
    nt_set_info = bind(N, "NtSetInformationFile", [P, C.POINTER(IO_STATUS_BLOCK), P, U32, I32])
    nt_error = bind(N, "RtlNtStatusToDosError", [I32], U32)
    close_handle = bind(K, "CloseHandle", [P])
    read_file = bind(K, "ReadFile", [P, P, U32, C.POINTER(U32), P])
    write_file = bind(K, "WriteFile", [P, P, U32, C.POINTER(U32), P])
    flush = bind(K, "FlushFileBuffers", [P])
    file_type = bind(K, "GetFileType", [P], U32)
    file_info = bind(K, "GetFileInformationByHandle", [P, C.POINTER(BY_HANDLE_FILE_INFORMATION)])
    info_ex = bind(K, "GetFileInformationByHandleEx", [P, I32, P, U32])
    set_info = bind(K, "SetFileInformationByHandle", [P, I32, P, U32])
    query_device = bind(K, "QueryDosDeviceW", [C.c_wchar_p, P, U32], U32)
    drive_type = bind(K, "GetDriveTypeW", [C.c_wchar_p], U32)
    volume_info = bind(K, "GetVolumeInformationByHandleW",
                       [P,P,U32,C.POINTER(U32),C.POINTER(U32),C.POINTER(U32),P,U32])
    process_handle = bind(K, "GetCurrentProcess", [], P)
    local_free = bind(K, "LocalFree", [P], P)
    open_token = bind(A, "OpenProcessToken", [P,U32,C.POINTER(P)])
    token_info = bind(A, "GetTokenInformation", [P,I32,P,U32,C.POINTER(U32)])
    sid_string = bind(A, "ConvertSidToStringSidW", [P,C.POINTER(P)])
    make_sd = bind(A, "ConvertStringSecurityDescriptorToSecurityDescriptorW",
                   [C.c_wchar_p,U32,C.POINTER(P),C.POINTER(U32)])

def _wincheck(ok):
    if not ok:
        raise C.WinError(C.get_last_error())

def _info(handle, directory):
    # FILE_TYPE_DISK, no junction/symlink/cloud-placeholder reparse tags;
    # all validations and later reads concern the same live handle.
    if file_type(handle) != 1:
        raise OSError("not a disk object")
    info = BY_HANDLE_FILE_INFORMATION()
    _wincheck(file_info(handle, C.byref(info)))
    if info.Attributes & 0x400 or bool(info.Attributes & 0x10) != directory:
        raise OSError("unexpected object or reparse point")
    if not directory and info.Links != 1:
        raise OSError("hardlinked file is excluded")
    return (info.SizeHigh << 32) | info.SizeLow

def _open(name, parent=None, *, write=False, is_directory=False, security=None):
    if parent is not None:
        check_name(name)
        _info(parent, True)
    encoded = name.encode("utf-16-le")
    buff = C.create_string_buffer(encoded+b"\0\0")
    us = UNICODE_STRING(len(encoded),len(encoded)+2,C.addressof(buff))
    # OBJ_CASE_INSENSITIVE + OBJ_DONT_REPARSE; the latter is documented on
    # OBJECT_ATTRIBUTES but not listed in NtCreateFile's user-mode table.
    # Fail closed if unsupported: never retry with less restrictive flags.
    attrs = OBJECT_ATTRIBUTES(C.sizeof(OBJECT_ATTRIBUTES),parent,C.pointer(us),
                               0x40|0x1000,security,None)
    io = IO_STATUS_BLOCK()
    result = P()
    # FILE_READ_ATTRIBUTES and FILE_READ_DATA / FILE_LIST_DIRECTORY;
    # request FILE_TRAVERSE only for intended directory handles.
    access = 0x100000 | 0x80 | (0x2 | 0x10000 if write else 0x1)
    if is_directory:
        access |= 0x20
    # FILE_SYNCHRONOUS_IO_NONALERT | FILE_OPEN_REPARSE_POINT, type-neutral
    # (FILE_DIRECTORY_FILE and FILE_OPEN_REPARSE_POINT not documented together).
    status = nt_create(C.byref(result),access,C.byref(attrs),C.byref(io),None,
                       0x80,0 if write else 1,2 if write else 1,
                       0x20|0x200000,None,0)
    if status != 0:
        if result.value:
            close_handle(result)
        raise C.WinError(nt_error(status))
    return result.value

@contextmanager
def directory(path):
    drive, names = path_parts(absolute(path))
    # Refuse UNC, SUBST, device namespaces and network/removable volumes.
    # Resolve the selected drive's local HarddiskVolume device once, then
    # address a root handle directly rather than resolving the drive again.
    if os.name != "nt":
        raise OSError("Windows backend requires Windows")
    if drive_type(drive) != 3:
        raise OSError("only fixed drives are supported")
    device = C.create_unicode_buffer(32768)
    _wincheck(query_device(drive[:2], device, len(device)))
    if not re.fullmatch(r"\\Device\\HarddiskVolume[0-9]+", device.value, re.I):
        raise OSError("only direct local volumes are supported")
    with ExitStack() as stack:
        handle = _open(device.value+"\\",is_directory=True)
        stack.callback(close_handle,handle)
        _info(handle,True)
        fs = C.create_unicode_buffer(32)
        _wincheck(volume_info(handle,None,0,None,None,None,fs,len(fs)))
        if fs.value.upper() != "NTFS":
            raise OSError("only NTFS is supported")
        for name in names:
            handle = _open(name,handle,is_directory=True)
            stack.callback(close_handle,handle)
            _info(handle,True)
        yield handle

def list_names(handle):
    _info(handle,True)
    result = []
    first = True
    while True:
        buf = C.create_string_buffer(MAX_DIR_BUFFER)
        # FileIdBothDirectoryRestartInfo and FileIdBothDirectoryInfo.
        ok = info_ex(handle,11 if first else 10,buf,MAX_DIR_BUFFER)
        first = False
        if not ok:
            code = C.get_last_error()
            if code == 18:  # ERROR_NO_MORE_FILES
                break
            raise C.WinError(code)
        # FILE_ID_BOTH_DIR_INFO offsets are fixed by the SDK layout, including
        # 8-byte FileId alignment. Fail closed on malformed length/offset.
        raw = buf.raw
        offset = 0
        while True:
            if offset+104 > len(raw):
                raise OSError("invalid directory record")
            nxt = struct.unpack_from("<I",raw,offset)[0]
            count = struct.unpack_from("<I",raw,offset+60)[0]
            end = offset+nxt if nxt else len(raw)
            if (not count or count%2 or count>510 or offset+104+count>end or
                    end>len(raw) or nxt and nxt%8):
                raise OSError("invalid directory record")
            name = raw[offset+104:offset+104+count].decode("utf-16-le")
            if name not in (".",".."):
                result.append(name)
                if len(result)>MAX_ENTRIES:
                    raise ValueError("directory exceeds enumeration bound")
            if not nxt:
                break
            offset=end
    return sorted(result)

def pinned_read(path,maximum):
    path = absolute(path)
    with directory(path.parent) as parent:
        handle = _open(path.name,parent)
        try:
            size = _info(handle,False)
            if size > maximum:
                raise ValueError("oversized file")
            raw = bytearray()
            while len(raw)<=maximum:
                count = min(65536,maximum+1-len(raw))
                buf = C.create_string_buffer(count)
                got = U32()
                if not read_file(handle,buf,count,C.byref(got),None):
                    if C.get_last_error()==38:  # ERROR_HANDLE_EOF
                        break
                    _wincheck(False)
                if not got.value:
                    break
                raw += buf.raw[:got.value]
            if len(raw)>maximum or len(raw)!=size or _info(handle,False)!=size:
                raise ValueError("file changed or exceeds bound")
            return bytes(raw)
        finally:
            close_handle(handle)

@contextmanager
def private_descriptor():
    # Protected DACL with only the caller token's user SID. Do not copy
    # permissive inherited ACEs from a shared parent directory.
    token=P()
    _wincheck(open_token(process_handle(),8,C.byref(token)))
    try:
        need=U32()
        token_info(token,1,None,0,C.byref(need))
        if not 0<need.value<=65536:
            raise OSError("unexpected token size")
        buf=C.create_string_buffer(need.value)
        _wincheck(token_info(token,1,buf,need.value,C.byref(need)))
        sid=C.cast(buf,C.POINTER(P)).contents
        pointer=P()
        _wincheck(sid_string(sid,C.byref(pointer)))
        try:
            string=C.wstring_at(pointer)
        finally:
            local_free(pointer)
        if not re.fullmatch(r"S-1-[0-9]+(?:-[0-9]+)+",string):
            raise OSError("unexpected user SID")
        descriptor=P()
        _wincheck(make_sd("D:P(A;;FA;;;"+string+")",1,C.byref(descriptor),None))
        try:
            yield descriptor.value
        finally:
            local_free(descriptor)
    finally:
        close_handle(token)

def _rename_no_replace(handle,parent,name):
    buf = _same_parent_rename_buffer(name)
    _info(parent, True)
    _info(handle, False)
    # V1 failed Windows runner at SetFileInformationByHandle(FileRenameInfo)
    # with a non-NULL destination directory (WinError 87). The documented
    # native FileRenameInformation contract instead supports same-directory
    # rename by a simple basename and NULL RootDirectory. In this API that
    # means the source file's parent, NOT the process working directory.
    # publish() exclusively created this very handle relative to the still
    # held parent; neither has delete sharing. ReplaceIfExists stays FALSE.
    # Never resolve an absolute path or retry with a weaker/Win32 operation.
    io = IO_STATUS_BLOCK()
    status = nt_set_info(handle, C.byref(io), buf, len(buf), 10)
    if status != 0:
        raise C.WinError(nt_error(status))

def publish(parent,name,payload):
    # Exclusively create a private temporary file relative to the already
    # pinned directory; write/flush, then atomic handle rename without replace.
    check_name(name)
    with private_descriptor() as sd:
        handle=_open(".context-"+secrets.token_hex(16),parent,write=True,security=sd)
    published=False
    try:
        _info(handle,False)
        for offset in range(0,len(payload),65536):
            part=payload[offset:offset+65536]
            buf=C.create_string_buffer(part)
            got=U32()
            _wincheck(write_file(handle,buf,len(part),C.byref(got),None))
            if got.value!=len(part):
                raise OSError("short write")
        _wincheck(flush(handle))
        _rename_no_replace(handle,parent,name)
        published=True
    finally:
        try:
            if not published:
                # Delete only the newly created file by its held handle.
                delete=C.c_ubyte(1)
                _wincheck(set_info(handle,4,C.byref(delete),C.sizeof(delete)))
        finally:
            close_handle(handle)

def source_paths(root):
    paths=[]
    for relative,suffix in (("src/game",".ts"),("src/components",".tsx")):
        folder=root/relative
        try:
            with directory(folder) as handle:
                names=list_names(handle)
        except OSError:
            continue
        for name in names:
            if name.endswith(suffix) and not name.startswith("."):
                try:
                    check_name(name)
                except ValueError:
                    continue
                paths.append(folder/name)
    paths.extend([root/"src/styles.css",root/"src/main.tsx"])
    if len(paths)>MAX_FILES:
        raise ValueError("source allowlist exceeds bounded count")
    return paths

def index(root,db):
    import hashlib
    root,db=absolute(root),absolute(db)
    check_name(db.name)
    with directory(root), directory(db.parent) as parent, closing(sqlite3.connect(":memory:")) as c:
        # Early existing-target refusal is only a convenience. Publication
        # itself still uses the atomic no-replace handle operation.
        try:
            existing=_open(db.name,parent)
        except FileNotFoundError:
            pass
        else:
            close_handle(existing)
            raise FileExistsError("destination exists")
        count=total=skipped=0
        digest=hashlib.sha256()
        c.execute("PRAGMA temp_store=MEMORY")
        c.execute("CREATE TABLE metadata (marker TEXT NOT NULL, snapshot TEXT NOT NULL)")
        c.execute("CREATE VIRTUAL TABLE chunks USING fts5(path UNINDEXED,line UNINDEXED,content)")
        for source in source_paths(root):
            try:
                raw=pinned_read(source,MAX_FILE)
                if b"\0" in raw or SENSITIVE.search(raw):
                    raise ValueError("excluded source")
                lines=raw.decode("utf-8").splitlines()
            except (OSError,ValueError):
                skipped+=1
                continue
            relative=source.relative_to(root).as_posix()
            digest.update(relative.encode()+b"\0"+hashlib.sha256(raw).digest())
            count+=1
            total+=len(raw)
            if total>MAX_SOURCE_TOTAL:
                raise ValueError("source exceeds Windows memory bound")
            for n in range(0,len(lines),30):
                c.execute("INSERT INTO chunks VALUES(?,?,?)",(relative,n+1,"\n".join(lines[n:n+30])))
        c.execute("INSERT INTO metadata VALUES(?,?)",(MARKER,digest.hexdigest()))
        c.commit()
        check=c.execute("PRAGMA quick_check").fetchone()[0]
        if check!="ok":
            raise ValueError("index integrity check failed")
        chunks=c.execute("SELECT COUNT(*) FROM chunks").fetchone()[0]
        payload=c.serialize()
        if len(payload)>MAX_DB:
            raise ValueError("index exceeds memory bound")
        publish(parent,db.name,payload)
        return dict(files=count,bytes=total,skipped=skipped,chunks=chunks,
                    snapshot_sha256=digest.hexdigest(),integrity=check)

def search(db,query,limit):
    try:
        raw=pinned_read(db,MAX_DB)
    except OSError as exc:
        raise ValueError("expected an existing private regular index") from exc
    with closing(sqlite3.connect(":memory:")) as c:
        c.deserialize(raw)
        c.execute("PRAGMA query_only=ON")
        c.execute("PRAGMA trusted_schema=OFF")
        row=c.execute("SELECT marker,snapshot FROM metadata").fetchone()
        if not row or row[0]!=MARKER:
            raise ValueError("not a DALVETER source index")
        rows=c.execute("""SELECT path,line,snippet(chunks,2,'[',']',' … ',24)
            FROM chunks WHERE chunks MATCH ? ORDER BY rank LIMIT ?""",
            (query,max(1,min(20,int(limit)))))
        return [{"path":path,"line":line,"snippet":excerpt[:MAX_SNIPPET],
                 "truncated":len(excerpt)>MAX_SNIPPET,"snapshot_sha256":row[1]}
                for path,line,excerpt in rows]
