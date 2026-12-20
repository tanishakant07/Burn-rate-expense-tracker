package expo.modules.smsreader

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.provider.Telephony
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SmsReaderModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("SmsReader")

    Events("onSms")

    OnCreate {
      SmsBus.listener = { msg -> sendEvent("onSms", msg) }
    }

    OnDestroy {
      SmsBus.listener = null
    }

    Function("hasPermission") {
      val c = appContext.reactContext ?: return@Function false
      c.checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED &&
        c.checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
    }

    AsyncFunction("readInbox") { sinceMs: Double, limit: Int ->
      val out = mutableListOf<Map<String, Any?>>()
      if (context.checkSelfPermission(Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) {
        return@AsyncFunction out
      }
      val cursor = context.contentResolver.query(
        Telephony.Sms.Inbox.CONTENT_URI,
        arrayOf(Telephony.Sms._ID, Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE),
        "${Telephony.Sms.DATE} > ?",
        arrayOf(sinceMs.toLong().toString()),
        "${Telephony.Sms.DATE} DESC"
      )
      cursor?.use {
        val iId = it.getColumnIndexOrThrow(Telephony.Sms._ID)
        val iAddr = it.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
        val iBody = it.getColumnIndexOrThrow(Telephony.Sms.BODY)
        val iDate = it.getColumnIndexOrThrow(Telephony.Sms.DATE)
        while (it.moveToNext() && out.size < limit) {
          out.add(
            mapOf(
              "id" to it.getString(iId),
              "address" to (it.getString(iAddr) ?: ""),
              "body" to (it.getString(iBody) ?: ""),
              "date" to it.getLong(iDate).toDouble()
            )
          )
        }
      }
      out
    }

    Function("hasNotificationAccess") {
      val c = appContext.reactContext ?: return@Function false
      PaymentNotificationListener.hasAccess(c)
    }

    Function("openNotificationAccessSettings") {
      val c = context
      val intent = if (Build.VERSION.SDK_INT >= 30) {
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(
          Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
          PaymentNotificationListener.component(c).flattenToString()
        )
      } else {
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
      }
      c.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    /** True when Android has been hiding bank/payment notification text from this app (Android 15+). */
    Function("notificationsHidden") {
      val c = appContext.reactContext ?: return@Function false
      Paisa.isHidden(c)
    }

    /** Payments seen in notifications since the last call (they have no inbox to re-read). */
    Function("drainNotificationQueue") {
      Paisa.drainQueue(context)
    }

    Function("setSnapshot") { json: String ->
      Paisa.saveSnapshotJson(context, json)
    }

    Function("scheduleDaily") {
      Paisa.scheduleAlarms(context)
    }

    Function("testNotification") { kind: String ->
      when (kind) {
        "morning" -> Paisa.postMorning(context)
        "night" -> Paisa.postNight(context)
        else -> Paisa.postTxn(context, 250.0, "Blinkit (test)")
      }
    }
  }
}

/** Lets the static BroadcastReceiver hand live SMS to the running JS app. */
object SmsBus {
  @Volatile
  var listener: ((Map<String, Any?>) -> Unit)? = null
}
