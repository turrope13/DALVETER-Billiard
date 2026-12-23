package ru.dalveter.billiard.qa;

public final class RouteProbe {
    static int checks;
    static void check(boolean ok,String name){if(!ok)throw new AssertionError(name);checks++;System.out.println("PASS "+name);}
    public static void main(String[] args){
        String base=LocalRoute.ORIGIN+LocalRoute.MOUNT;
        check(VerifiedAssets.MIME.size()==13,"exact generated count");
        for(String name:VerifiedAssets.MIME.keySet())check(name.equals(LocalRoute.assetName("GET",base+name,VerifiedAssets.MIME)),"allow "+name);
        String[] denied={"http://appassets.androidplatform.net/billiard/index.html","https://appassets.androidplatform.net.evil.example/billiard/index.html","https://appassets.androidplatform.net@evil.example/billiard/index.html","https://appassets.androidplatform.net:443/billiard/index.html","file:///android_asset/billiard/index.html","content://anything/index.html","blob:"+LocalRoute.ORIGIN+"/x","about:blank",base+"index.html?x=1",base+"index.html#x",base+"%69ndex.html",base+"../billiard/index.html",base+"assets\\index.html",base+".hidden",base+"missing.js",base,base+"index.html\n",base+"sw.js",base+"offline-assets.json",null};
        for(String url:denied)check(LocalRoute.assetName("GET",url,VerifiedAssets.MIME)==null,"deny "+String.valueOf(url).replace("\n","\\n"));
        check(LocalRoute.assetName("POST",base+"index.html",VerifiedAssets.MIME)==null,"deny POST");
        check(LocalRoute.assetName(null,base+"index.html",VerifiedAssets.MIME)==null,"deny missing method");
        check(LocalRoute.allowNavigation("GET",LocalRoute.ENTRY,true),"allow exact main frame entry");
        check(!LocalRoute.allowNavigation("GET",LocalRoute.ENTRY,false),"deny subframe navigation");
        check(!LocalRoute.allowNavigation("POST",LocalRoute.ENTRY,true),"deny POST entry navigation");
        check(!LocalRoute.allowNavigation("GET",base+"sw.js",true),"deny SW top navigation");
        check(!LocalRoute.allowNavigation("GET","https://example.com",true),"deny external main navigation");
        System.out.println("CHECKS "+checks);
    }
}
