package pl.asqo.local;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.view.*;
import java.io.*;
import java.util.*;

public final class MainActivity extends Activity {
 // Virtual origin is required by Android Bridge. No asset falls through to the web.
 static final String HOST="qa-orchestrator.blithekelp.chatgpt.site";
 static final String HOME="https://"+HOST+"/";
 WebView web;
 ValueCallback<Uri[]> chooser;
 byte[] output;
 public void onCreate(Bundle state){
  super.onCreate(state);
  web=new WebView(this);
  setContentView(web);
  web.setOnApplyWindowInsetsListener((v,insets)->{
   android.graphics.Insets i=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
   v.setPadding(i.left,i.top,i.right,i.bottom);return insets;
  });
  WebSettings cfg=web.getSettings();
  cfg.setAllowFileAccess(false);cfg.setAllowContentAccess(false);
  cfg.setDomStorageEnabled(true);cfg.setJavaScriptEnabled(true);
  CookieManager.getInstance().setAcceptCookie(false);
  web.setWebViewClient(new WebViewClient(){
   public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
    Uri u=r.getUrl();
    if(r.isForMainFrame()&&u.toString().matches("intent://launch/[0-9a-f-]{36}#Intent;scheme=asqo-explore;package=com[.]qaorchestrator[.]androidbridge;end")){
     try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("asqo-explore://launch"+u.getPath())).setPackage("com.qaorchestrator.androidbridge"));}catch(Exception e){android.widget.Toast.makeText(MainActivity.this,"Android Bridge unavailable",1).show();}
     return true;
    }
    if(u.toString().startsWith(HOME+"#")||u.toString().startsWith(HOME+"index.html#"))return false;
    if(r.hasGesture()&&r.isForMainFrame()&&"https".equals(u.getScheme())&&!HOST.equals(u.getHost())){
     try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception ignored){}
    }
    return true;
   }
   public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
    Uri u=r.getUrl();String host=u.getHost();
    if("https".equals(u.getScheme())&&u.getPort()==-1){
     if(!r.isForMainFrame()&&("api.github.com".equals(host)||"raw.githubusercontent.com".equals(host)||"api.openai.com".equals(host)))return null;
     if(HOST.equals(host)){
      String path=u.getPath().substring(1);
      if(path.isEmpty())path="index.html";
      if(path.matches("[a-zA-Z0-9_./-]+")&&!path.contains("..")){
       String type=path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":path.endsWith(".png")?"image/png":path.endsWith(".svg")?"image/svg+xml":path.endsWith(".webmanifest")?"application/manifest+json":"text/html";
       try{return new WebResourceResponse(type,"UTF-8",getAssets().open(path));}catch(IOException ignored){}
      }
     }
    }
    return new WebResourceResponse("text/plain","UTF-8",404,"Not found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
   }
  });
  web.setWebChromeClient(new WebChromeClient(){
   public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> callback,FileChooserParams params){
    if(chooser!=null)chooser.onReceiveValue(null);
    chooser=callback;
    Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
    i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
    try{startActivityForResult(i,1);}catch(Exception e){chooser.onReceiveValue(null);chooser=null;}
    return true;
   }
   public boolean onJsPrompt(WebView w,String url,String message,String value,JsPromptResult result){
    if(!url.startsWith(HOME)||!message.startsWith("qa-save:"))return false;
    if(output!=null||value==null||value.length()>24000000){result.cancel();return true;}
    try{
     output=android.util.Base64.decode(value,android.util.Base64.DEFAULT);
     String name=message.substring(8).replaceAll("[^a-zA-Z0-9._-]","_");
     startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE,name),2);
     result.confirm("ok");
    }catch(Exception e){output=null;result.cancel();}
    return true;
   }
  });
  web.loadUrl(HOME+"index.html#run");
 }
 protected void onActivityResult(int request,int code,Intent data){
  super.onActivityResult(request,code,data);
  if(request==1&&chooser!=null){
   ArrayList<Uri> files=new ArrayList<>();
   if(code==RESULT_OK&&data!=null){
    ClipData clip=data.getClipData();
    if(clip!=null){for(int i=0;i<clip.getItemCount();i++)files.add(clip.getItemAt(i).getUri());}
    else if(data.getData()!=null)files.add(data.getData());
   }
   files.removeIf(u->u==null||!"content".equals(u.getScheme()));
   chooser.onReceiveValue(files.isEmpty()?null:files.toArray(new Uri[0]));chooser=null;
  }
  if(request==2&&output!=null){
   if(code==RESULT_OK&&data!=null&&data.getData()!=null){
    try(OutputStream stream=getContentResolver().openOutputStream(data.getData())){stream.write(output);}
    catch(Exception e){android.widget.Toast.makeText(this,"Could not save file",1).show();}
   }
   output=null;
  }
 }
 public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
}
