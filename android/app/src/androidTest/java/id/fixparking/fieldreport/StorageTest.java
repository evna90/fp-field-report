package id.fixparking.fieldreport;

import static org.junit.Assert.*;
import androidx.test.platform.app.InstrumentationRegistry;
import com.getcapacitor.JSArray;
import com.getcapacitor.community.database.sqlite.CapacitorSQLite;
import com.getcapacitor.community.database.sqlite.SQLite.SqliteConfig;
import java.util.Hashtable;
import java.util.UUID;
import org.json.JSONObject;
import org.junit.Test;

public class StorageTest {
    @Test public void transactionAndReopen() throws Exception {
        var runner = InstrumentationRegistry.getInstrumentation();
        var ctx = runner.getTargetContext();
        var config = new SqliteConfig();
        config.setIsEncryption(false);
        String name="audit"+UUID.randomUUID().toString().replace("-","");
        JSONObject data;
        try(var input=runner.getContext().getAssets().open("fixture.json");
            var reader=new java.util.Scanner(input, "UTF-8")){
            data=new JSONObject(reader.useDelimiter("\\A").next());
        }
        var db=new CapacitorSQLite(ctx,config);
        db.createConnection(name,false,"no-encryption",1,new Hashtable<>(),false);
        db.open(name,false);
        try {
            db.execute(name,"PRAGMA foreign_keys=ON;",false,false);
            db.execute(name,data.getString("schema"),true,false);
            for (String key:new String[]{"draft","final"})
                db.executeSet(name,new JSArray(data.getString(key)),true,false,"no");
            db.close(name,false);
            db.open(name,false);
            assertEquals(1,db.query(name,"SELECT id FROM reports",new JSArray(),false).length());
            assertEquals(2,db.query(name,"SELECT doc FROM generation",new JSArray(),false).length());
            assertEquals(0,db.query(name,"PRAGMA foreign_key_check",new JSArray(),false).length());
        } finally {
            db.close(name,false);
            ctx.deleteDatabase(name+"SQLite.db");
        }
    }
}
