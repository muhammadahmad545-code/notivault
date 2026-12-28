package test.fakechat;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Person;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Behaves like a chat app on the emulator: shows a chat's unread messages in one notification (posting the
 * whole list again each time, with every message's own time), and saves or deletes files in its media folder.
 */
public class Sender extends BroadcastReceiver {
  @Override
  public void onReceive(Context context, Intent intent) {
    try {
      JSONObject o = new JSONObject(new String(Base64.decode(intent.getStringExtra("data"), Base64.DEFAULT), "UTF-8"));
      File media = new File(context.getExternalMediaDirs()[0], "WhatsApp/Media");
      if (o.has("mkdirs")) {
        for (String name : new String[] {"WhatsApp Voice Notes", "WhatsApp Images", "WhatsApp Video", "WhatsApp Documents"}) new File(media, name).mkdirs();
      } else if (o.has("save")) {
        File to = new File(media, o.getString("save"));
        to.getParentFile().mkdirs();
        try (InputStream in = context.getAssets().open(o.getString("asset")); OutputStream out = new FileOutputStream(to)) {
          byte[] buffer = new byte[4096];
          for (int n; (n = in.read(buffer)) > 0; ) {
            out.write(buffer, 0, n);
            out.flush();
            Thread.sleep(5); // A download takes a moment, so the file is seen half written first.
          }
        }
      } else if (o.has("delete")) {
        new File(media, o.getString("delete")).delete();
      } else if (o.has("plain")) {
        plain(context, o);
      } else {
        show(context, o);
      }
      setResultCode(1);
    } catch (Exception e) {
      android.util.Log.e("FakeChat", "failed", e);
      setResultCode(2);
    }
  }

  /** An ordinary notification, as from an app that is not a chat. Tapping it opens the phone's date settings. */
  private void plain(Context context, JSONObject o) {
    NotificationManager nm = context.getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel("m", "Messages", NotificationManager.IMPORTANCE_DEFAULT));
    Intent date = new Intent(android.provider.Settings.ACTION_DATE_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    Notification.Builder n = new Notification.Builder(context, "m")
        .setSmallIcon(android.R.drawable.stat_notify_chat)
        .setContentTitle(o.optString("title"))
        .setContentText(o.optString("plain"))
        .setContentIntent(android.app.PendingIntent.getActivity(context, 1, date, android.app.PendingIntent.FLAG_IMMUTABLE));
    if (o.has("big")) n.setStyle(new Notification.BigTextStyle().bigText(o.optString("big")));
    nm.notify(("plain" + o.optString("plain")).hashCode(), n.build());
  }

  private void show(Context context, JSONObject o) throws Exception {
    NotificationManager nm = context.getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel("m", "Messages", NotificationManager.IMPORTANCE_DEFAULT));
    JSONArray messages = o.getJSONArray("messages");
    int id = o.getString("title").hashCode();
    if (messages.length() == 0) {
      nm.cancel(id);
      return;
    }
    Notification.MessagingStyle style = new Notification.MessagingStyle(new Person.Builder().setName("You").build());
    if (o.optBoolean("group")) style.setConversationTitle(o.getString("title")).setGroupConversation(true);
    for (int i = 0; i < messages.length(); i++) {
      JSONObject m = messages.getJSONObject(i);
      Notification.MessagingStyle.Message message =
          new Notification.MessagingStyle.Message(m.getString("text"), m.getLong("at"), new Person.Builder().setName(m.getString("from")).build());
      if (m.has("photo")) message.setData("image/png", Uri.parse("content://test.fakechat.photos/" + m.getString("photo")));
      style.addMessage(message);
    }
    nm.notify(id, new Notification.Builder(context, "m")
        .setSmallIcon(android.R.drawable.stat_notify_chat)
        .setContentTitle(o.getString("title"))
        .setCategory(Notification.CATEGORY_MESSAGE)
        .setStyle(style)
        .build());
  }
}
