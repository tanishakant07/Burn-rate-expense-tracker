package expo.modules.smsreader

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Reads payment notifications from a fixed list of apps. Everything else Android shows is
 * ignored on the first line of onNotificationPosted and never stored.
 *
 * Why: some payments never produce a plain SMS – banks increasingly send alerts as RCS
 * (shown by Google Messages, but not stored as SMS), and some skip small UPI payments.
 */
class PaymentNotificationListener : NotificationListenerService() {

  override fun onNotificationPosted(sbn: StatusBarNotification) {
    val kind = Apps.kindOf(sbn.packageName) ?: return
    val n = sbn.notification ?: return
    if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
    if (n.flags and Notification.FLAG_ONGOING_EVENT != 0) return

    val ex = n.extras ?: return
    val title = ex.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim() ?: ""
    var text = (ex.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: ex.getCharSequence(Notification.EXTRA_TEXT))
      ?.toString()?.trim() ?: ""
    // The main text is the message that just arrived. Chat apps also attach the whole unread
    // thread (MessagingStyle), which can include older messages: only use it if text is empty.
    if (text.isBlank()) lastMessage(ex)?.let { text = it }
    if (text.isBlank()) return
    // Android 15+ hides notifications it thinks contain one-time codes – bank alerts included –
    // and hands third-party listeners a fixed placeholder. Remember that so Settings can explain the fix.
    if (isRedacted(text)) {
      Paisa.markHidden(this, true)
      return
    }
    Paisa.markHidden(this, false)

    val chat = kind == Apps.Kind.CHAT
    // Chat apps: title is the sender ("HDFC Bank"). UPI/bank apps: the title often holds the amount.
    val sender = if (chat) title else Apps.label(sbn.packageName)
    val body = if (chat) text else listOf(title, text).filter { it.isNotEmpty() }.joinToString(". ")

    if (!Paisa.firstTime(this, "${sbn.packageName}|${body.hashCode()}")) return
    // Apps re-post old notifications (a new message in the same thread, app restarts), so use the time the
    // message itself carries – MessagingStyle stores it per message – and only fall back to the post time.
    val now = System.currentTimeMillis() + 60_000
    val at = messageTime(ex, text)?.takeIf { it in 1..now }
      ?: n.`when`.takeIf { it in 1..now }
      ?: sbn.postTime
    Paisa.handleIncoming(this, sender, body, at, kind = "notif", chat = chat)
  }

  private fun isRedacted(text: String): Boolean {
    val t = text.lowercase()
    return t == "sensitive notification content hidden" || (t.startsWith("sensitive") && t.endsWith("hidden"))
  }

  @Suppress("DEPRECATION")
  private fun messageTime(ex: Bundle, text: String): Long? {
    val msgs = ex.getParcelableArray(Notification.EXTRA_MESSAGES) ?: return null
    return msgs.filterIsInstance<Bundle>()
      .lastOrNull { it.getCharSequence("text")?.toString()?.trim() == text }
      ?.getLong("time")
      ?.takeIf { it > 0 }
  }

  @Suppress("DEPRECATION")
  private fun lastMessage(ex: Bundle): String? {
    val msgs = ex.getParcelableArray(Notification.EXTRA_MESSAGES) ?: return null
    val last = msgs.lastOrNull() as? Bundle ?: return null
    return last.getCharSequence("text")?.toString()?.trim()?.takeIf { it.isNotEmpty() }
  }

  companion object {
    fun component(ctx: Context) = ComponentName(ctx, PaymentNotificationListener::class.java)

    fun hasAccess(ctx: Context): Boolean {
      val nm = ctx.getSystemService(android.app.NotificationManager::class.java)
      if (Build.VERSION.SDK_INT >= 27) return nm.isNotificationListenerAccessGranted(component(ctx))
      val flat = android.provider.Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners") ?: ""
      return flat.contains(ctx.packageName)
    }
  }
}

object Apps {
  enum class Kind { UPI, BANK, CHAT }

  private val upi = mapOf(
    "com.phonepe.app" to "PhonePe",
    "com.google.android.apps.nbu.paisa.user" to "Google Pay",
    "net.one97.paytm" to "Paytm",
    "in.org.npci.upiapp" to "BHIM",
    "com.dreamplug.androidapp" to "CRED",
    "com.mobikwik_new" to "MobiKwik",
    "com.freecharge.android" to "Freecharge",
    "money.super.payments" to "super.money",
    "in.amazon.mShop.android.shopping" to "Amazon Pay",
  )

  private val bank = mapOf(
    "com.snapwork.hdfc" to "HDFC Bank",
    "com.hdfcbank.payzapp" to "PayZapp",
    "com.csam.icici.bank.imobile" to "ICICI Bank",
    "com.sbi.lotusintouch" to "SBI YONO",
    "com.sbi.SBIFreedomPlus" to "SBI",
    "com.axis.mobile" to "Axis Bank",
    "com.msf.kbank.mobile" to "Kotak Bank",
    "com.idfcfirstbank.optimus" to "IDFC First",
    "com.Version1" to "PNB",
    "com.bankofbaroda.mconnect" to "Bank of Baroda",
    "com.YesBank" to "Yes Bank",
    "com.jupiter.money" to "Jupiter",
    "com.epifi.paisa" to "Fi",
    "com.onecard.app" to "OneCard",
    "com.sliceit.app" to "slice",
  )

  private val chat = setOf(
    "com.google.android.apps.messaging", // Google Messages (SMS + RCS bank alerts)
    "com.samsung.android.messaging",
    "com.android.mms",
    "com.truecaller",
  )

  fun kindOf(pkg: String): Kind? = when {
    pkg in upi -> Kind.UPI
    pkg in bank -> Kind.BANK
    pkg in chat -> Kind.CHAT
    else -> null
  }

  fun label(pkg: String): String = upi[pkg] ?: bank[pkg] ?: pkg
}
