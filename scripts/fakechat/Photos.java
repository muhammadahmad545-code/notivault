package test.fakechat;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.net.Uri;
import java.io.FileNotFoundException;
import java.io.IOException;

/** The photo attached to a notification. Only apps the notification is shown to may read it. */
public class Photos extends ContentProvider {
  @Override public boolean onCreate() { return true; }
  @Override public String getType(Uri uri) { return "image/png"; }
  @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
  @Override public Uri insert(Uri uri, ContentValues values) { return null; }
  @Override public int delete(Uri uri, String s, String[] a) { return 0; }
  @Override public int update(Uri uri, ContentValues v, String s, String[] a) { return 0; }

  @Override public AssetFileDescriptor openAssetFile(Uri uri, String mode) throws FileNotFoundException {
    try {
      return getContext().getAssets().openFd(uri.getLastPathSegment());
    } catch (IOException e) {
      throw new FileNotFoundException(e.getMessage());
    }
  }
}
