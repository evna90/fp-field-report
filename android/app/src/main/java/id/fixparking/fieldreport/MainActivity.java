package id.fixparking.fieldreport;

import android.content.Intent;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state) {
        registerPlugin(DocumentsPlugin.class);
        bridgeBuilder.addWebViewListener(new WebViewListener() {
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // The renderer cannot be reused. BridgeActivity disposes of it on detach.
                if (view.getParent() instanceof ViewGroup parent) parent.removeView(view);
                if (!isFinishing() && !isDestroyed()) {
                    startActivity(new Intent(MainActivity.this, RecoveryActivity.class));
                    finish();
                }
                return true;
            }
        });
        super.onCreate(state);
    }
}
