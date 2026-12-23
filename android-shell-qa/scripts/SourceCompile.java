// Host-only Java compiler entrypoint. Uses JDK compiler API through source launch,
// no Android SDK, no Android stubs, no external dependencies.
import javax.tools.ToolProvider;
import java.util.ArrayList;
import java.util.List;
public class SourceCompile {
    public static void main(String[] args) {
        var compiler=ToolProvider.getSystemJavaCompiler();
        if (compiler == null) throw new IllegalStateException("No Java compiler module");
        List<String> options=new ArrayList<>(List.of("-source","17","-target","17","-encoding","UTF-8"));
        options.addAll(List.of(args));
        int result=compiler.run(null,System.out,System.err,options.toArray(String[]::new));
        if(result!=0)System.exit(result);
    }
}
