package id.fixparking.fieldreport;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.*;
import java.security.MessageDigest;

@CapacitorPlugin(name = "Documents")
public class DocumentsPlugin extends Plugin {
    private static final long LIMIT = 512L * 1024 * 1024;
    @Override public void load() {
        File dir = new File(getContext().getCacheDir(),"exports");
        File[] files = dir.listFiles();
        if (files != null) for (File f : files)
            if (System.currentTimeMillis() - f.lastModified() > 86400000L) f.delete();
    }

    private File exportFile(String path) throws IOException {
        File dir = new File(getContext().getCacheDir(), "exports").getCanonicalFile();
        File file = new File(getContext().getCacheDir(), path).getCanonicalFile();
        if (!dir.equals(file.getParentFile()) || !file.isFile()) throw new IOException();
        return file;
    }

    static byte[] render(File file, int index, int count) throws IOException {
        try (ParcelFileDescriptor input = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
             PdfRenderer renderer = new PdfRenderer(input)) {
            if (count != renderer.getPageCount() || index < 0 || index >= count) throw new IOException();
            try (PdfRenderer.Page page = renderer.openPage(index)) {
                float scale = 1500f / Math.max(page.getWidth(), page.getHeight());
                Bitmap image = Bitmap.createBitmap(Math.max(1, Math.round(page.getWidth() * scale)),
                    Math.max(1, Math.round(page.getHeight() * scale)), Bitmap.Config.ARGB_8888);
                try {
                    image.eraseColor(Color.WHITE);
                    page.render(image, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                    // Every report includes a non-white heading and footer.
                    boolean visible = false;
                    int[] row = new int[image.getWidth()];
                    for (int y = 0; y < image.getHeight() && !visible; y += 4) {
                        image.getPixels(row, 0, row.length, 0, y, row.length, 1);
                        for (int pixel : row) {
                            if (Color.green(pixel) < 200) {
                                visible = true;
                                break;
                            }
                        }
                    }
                    if (!visible) throw new IOException("Blank PDF page");
                    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                    if (!image.compress(Bitmap.CompressFormat.PNG, 100, bytes)) throw new IOException();
                    return bytes.toByteArray();
                } finally {
                    image.recycle();
                }
            }
        }
    }

    @PluginMethod public void previewPage(PluginCall call) {
        try {
            File file = exportFile(call.getString("path"));
            if (!file.getName().endsWith(".pdf")) throw new IOException();
            byte[] data = render(file, call.getInt("index", -1), call.getInt("count", 0));
            JSObject res = new JSObject();
            res.put("png", Base64.encodeToString(data, Base64.NO_WRAP));
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Pratinjau PDF gagal. Buka kembali laporan dan coba lagi.");
        }
    }

    @PluginMethod public void saveAs(PluginCall call) {
        boolean pdf = call.getBoolean("pdf",false);
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(pdf ? "application/pdf" : "application/octet-stream")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name"));
        startActivityForResult(call, intent, "selected");
    }
    @PluginMethod public void openBackup(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        startActivityForResult(call, intent, "selected");
    }
    private byte[] copy(InputStream src, OutputStream dst) throws Exception {
        MessageDigest hash = MessageDigest.getInstance("SHA-256");
        try (InputStream in = src; OutputStream out = dst) {
            byte[] buf = new byte[65536];
            long count = 0;
            for (int n; (n=in.read(buf))!=-1;) {
                count+=n;
                if (count>LIMIT) throw new IOException();
                if (out!=null) out.write(buf,0,n);
                hash.update(buf,0,n);
            }
            if (count==0) throw new IOException();
        }
        return hash.digest();
    }
    @ActivityCallback private void selected(PluginCall call, ActivityResult result) {
        if (call==null) return;
        if (result.getResultCode()!=Activity.RESULT_OK || result.getData()==null) {
            call.reject("Pemilihan dibatalkan"); return;
        }
        Uri uri = result.getData().getData();
        new Thread(()->{
            try {
                if (uri==null || !"content".equals(uri.getScheme())) throw new IOException();
                var resolver=getContext().getContentResolver();
                File dir = new File(getContext().getCacheDir(),"exports");
                dir.mkdirs();
                JSObject res=new JSObject();
                if ("openBackup".equals(call.getMethodName())) {
                    File dest=File.createTempFile("restore", ".fpb",dir);
                    copy(resolver.openInputStream(uri),new FileOutputStream(dest));
                    res.put("path","exports/"+dest.getName());
                    res.put("size",dest.length());
                } else {
                    File file=exportFile(call.getString("path"));
                    OutputStream stream=resolver.openOutputStream(uri,"wt");
                    if(stream==null) throw new IOException();
                    byte[] source=copy(new FileInputStream(file),stream);
                    if(!MessageDigest.isEqual(source,copy(resolver.openInputStream(uri),null))) throw new IOException();
                }
                call.resolve(res);
            } catch(Exception e){call.reject("Berkas gagal dibaca atau diverifikasi. Periksa ruang dan akses folder.");}
        }).start();
    }
}
