package id.fixparking.fieldreport;

import static org.junit.Assert.*;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.pdf.PdfDocument;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import org.junit.Test;

public class PdfPreviewTest {
    @Test public void renderSecondPageAndRejectInvalidPage() throws Exception {
        var context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("synthetic", ".pdf", context.getCacheDir());
        try {
            PdfDocument doc = new PdfDocument();
            try (var output = new FileOutputStream(file)) {
                for (int i = 1; i <= 2; i++) {
                    var page = doc.startPage(new PdfDocument.PageInfo.Builder(500, 750, i).create());
                    page.getCanvas().drawColor(i == 1 ? Color.WHITE : Color.BLACK);
                    doc.finishPage(page);
                }
                doc.writeTo(output);
            } finally {
                doc.close();
            }
            byte[] data = DocumentsPlugin.render(file, 1, 2);
            Bitmap bitmap = BitmapFactory.decodeByteArray(data, 0, data.length);
            assertNotNull(bitmap);
            assertEquals(1000, bitmap.getWidth());
            assertEquals(1500, bitmap.getHeight());
            assertEquals(Color.BLACK, bitmap.getPixel(500, 750));
            bitmap.recycle();
            assertThrows(IOException.class, () -> DocumentsPlugin.render(file, 0, 2));
            assertThrows(IOException.class, () -> DocumentsPlugin.render(file, 2, 2));
            assertThrows(IOException.class, () -> DocumentsPlugin.render(file, 0, 1));
        } finally {
            file.delete();
        }
    }
}
