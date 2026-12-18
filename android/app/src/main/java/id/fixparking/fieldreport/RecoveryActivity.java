package id.fixparking.fieldreport;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.os.Bundle;

/** No WebView or database writes here. Retry only on user action. */
public final class RecoveryActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        new AlertDialog.Builder(this)
            .setTitle(R.string.renderer_stopped)
            .setMessage(R.string.renderer_advice)
            .setPositiveButton(R.string.renderer_retry, (dialog, which) -> {
                startActivity(new Intent(this, MainActivity.class));
                finish();
            })
            .setNegativeButton(R.string.renderer_close, (dialog, which) -> finish())
            .setOnCancelListener(dialog -> finish())
            .show();
    }
}
