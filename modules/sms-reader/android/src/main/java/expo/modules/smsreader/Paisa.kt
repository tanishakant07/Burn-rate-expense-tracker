package expo.modules.smsreader

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import kotlin.math.roundToLong

/**
 * Everything the app needs to do while JS is not running: keep a tiny running total of today's
 * spend, and write the morning / night / per-payment notifications from it.
 * The JS app owns the real database and overwrites this snapshot whenever it opens.
 */
object Paisa {
  private const val PREFS = "paisa_native"
  private const val KEY = "snapshot"
  private const val CH_TXN = "paisa_txn"
  private const val CH_DAILY = "paisa_daily"
  const val ACTION_MORNING = "expo.modules.smsreader.MORNING"
  const val ACTION_NIGHT = "expo.modules.smsreader.NIGHT"

  // ---------------- snapshot ----------------

  fun saveSnapshotJson(ctx: Context, json: String) {
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json).apply()
  }

  fun snapshot(ctx: Context): JSONObject {
    val raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)
    return try { JSONObject(raw ?: "{}") } catch (e: Exception) { JSONObject() }
  }

  fun today(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Calendar.getInstance().time)

  fun dailyBudget(s: JSONObject): Double {
    val pool = s.optDouble("monthPool", 0.0)
    val days = Calendar.getInstance().getActualMaximum(Calendar.DAY_OF_MONTH)
    return if (days > 0) pool / days else 0.0
  }

  fun spentToday(s: JSONObject): Double =
    if (s.optString("date") == today()) s.optDouble("spentToday", 0.0) else 0.0

  /** Called from the SMS receiver so the night summary includes payments made while the app was closed. */
  fun addSpend(ctx: Context, amount: Double): Double {
    val s = snapshot(ctx)
    val spent = spentToday(s) + amount
    s.put("date", today())
    s.put("spentToday", spent)
    if (s.optString("topDate") != today()) s.put("topCategory", "")
    saveSnapshotJson(ctx, s.toString())
    return spent
  }

  // ---------------- incoming payments (SMS + notifications) ----------------

  private val lock = Any()

  /**
   * One payment often shows up twice (bank SMS + Google Messages/PhonePe notification).
   * Returns true if a payment of the same amount was already seen within 5 minutes.
   */
  private fun seenRecently(ctx: Context, amount: Double, at: Long): Boolean = synchronized(lock) {
    val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val old = try { JSONArray(prefs.getString("recent", "[]")) } catch (e: Exception) { JSONArray() }
    val keep = JSONArray()
    var hit = false
    for (i in 0 until old.length()) {
      val o = old.optJSONObject(i) ?: continue
      val t = o.optLong("t")
      if (System.currentTimeMillis() - t > 15 * 60_000) continue
      if (o.optDouble("a") == amount && kotlin.math.abs(t - at) < 5 * 60_000) hit = true
      keep.put(o)
    }
    if (!hit) keep.put(JSONObject().put("a", amount).put("t", at))
    prefs.edit().putString("recent", keep.toString()).apply()
    hit
  }

  /** Whether the last payment-app notification we got had its text hidden by Android. */
  fun markHidden(ctx: Context, hidden: Boolean) {
    val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    if (prefs.getBoolean("hidden", false) != hidden) prefs.edit().putBoolean("hidden", hidden).apply()
  }

  fun isHidden(ctx: Context): Boolean =
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("hidden", false)

  /** Same notification re-posted (updates, re-sorts): handle each text once. */
  fun firstTime(ctx: Context, key: String): Boolean = synchronized(lock) {
    val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val keys = (prefs.getString("seenKeys", "") ?: "").split("\n").filter { it.isNotEmpty() }
    if (key in keys) return@synchronized false
    prefs.edit().putString("seenKeys", (keys.takeLast(199) + key).joinToString("\n")).apply()
    true
  }

  /** Notification payments have no inbox to re-read later, so keep them until the app collects them. */
  private fun enqueue(ctx: Context, item: JSONObject) = synchronized(lock) {
    val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val q = try { JSONArray(prefs.getString("queue", "[]")) } catch (e: Exception) { JSONArray() }
    q.put(item)
    val trimmed = JSONArray()
    for (i in maxOf(0, q.length() - 300) until q.length()) trimmed.put(q.get(i))
    prefs.edit().putString("queue", trimmed.toString()).apply()
  }

  fun drainQueue(ctx: Context): List<Map<String, Any?>> = synchronized(lock) {
    val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val q = try { JSONArray(prefs.getString("queue", "[]")) } catch (e: Exception) { JSONArray() }
    prefs.edit().putString("queue", "[]").apply()
    (0 until q.length()).mapNotNull { q.optJSONObject(it) }.map {
      mapOf(
        "id" to it.optString("id"), "address" to it.optString("address"), "body" to it.optString("body"),
        "date" to it.optDouble("date"), "kind" to it.optString("kind"), "chat" to it.optBoolean("chat")
      )
    }
  }

  /** Shared path for every incoming message: running total, instant ping, hand-off to the app. */
  fun handleIncoming(ctx: Context, sender: String, body: String, date: Long, kind: String, chat: Boolean) {
    val hit = QuickParse.debit(sender, body, trusted = kind == "notif" && !chat)
    if (hit != null && !seenRecently(ctx, hit.first, date)) {
      addSpend(ctx, hit.first)
      if (snapshot(ctx).optBoolean("txnAlertsOn", true)) postTxn(ctx, hit.first, hit.second)
    }
    val item = mapOf(
      "id" to "$kind-$date", "address" to sender, "body" to body,
      "date" to date.toDouble(), "kind" to kind, "chat" to chat
    )
    if (kind == "notif") enqueue(ctx, JSONObject(item))
    // If the app is open, the list updates live.
    SmsBus.listener?.invoke(item)
  }

  // ---------------- formatting ----------------

  fun inr(n: Double): String {
    val v = n.roundToLong()
    val neg = v < 0
    val s = kotlin.math.abs(v).toString()
    val grouped = if (s.length <= 3) s else {
      val last3 = s.takeLast(3)
      var rest = s.dropLast(3)
      val parts = mutableListOf<String>()
      while (rest.length > 2) { parts.add(0, rest.takeLast(2)); rest = rest.dropLast(2) }
      if (rest.isNotEmpty()) parts.add(0, rest)
      parts.joinToString(",") + "," + last3
    }
    return (if (neg) "−" else "") + "₹" + grouped
  }

  private fun roast(spent: Double, budget: Double, top: String): String {
    val topLine = if (top.isNotEmpty()) " Most of it went to $top." else ""
    if (budget <= 0) return "Open the app and set your monthly income."
    if (spent == 0.0) return "Not a single rupee. Who are you and what have you done with the real you?"
    val r = spent / budget
    return when {
      r < 0.5 -> "Under half your budget. Your bank account just sent a thank-you note.$topLine"
      r < 0.9 -> "Solid day. Your future self might actually retire.$topLine"
      r <= 1.0 -> "Cutting it close, but you survived.$topLine"
      r < 1.4 -> "Over by ${inr(spent - budget)}. Bro, you're literally working to fund your own bad decisions.$topLine"
      r < 2.0 -> "Over by ${inr(spent - budget)}. Swiggy's quarterly results thank you for your service.$topLine"
      else -> "That's ${String.format(Locale.US, "%.1f", r)}× your budget. Even the Blinkit delivery guy is worried about you.$topLine"
    }
  }

  // ---------------- notifications ----------------

  private fun ensureChannels(ctx: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val nm = ctx.getSystemService(NotificationManager::class.java)
    nm.createNotificationChannel(NotificationChannel(CH_TXN, "Every payment", NotificationManager.IMPORTANCE_DEFAULT).apply {
      description = "A ping each time money leaves your account"
    })
    nm.createNotificationChannel(NotificationChannel(CH_DAILY, "Morning budget & night report", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "Your daily budget in the morning and how you did at night"
    })
  }

  private fun canNotify(ctx: Context): Boolean =
    Build.VERSION.SDK_INT < 33 ||
      ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

  private fun post(ctx: Context, id: Int, channel: String, title: String, text: String) {
    if (!canNotify(ctx)) return
    ensureChannels(ctx)
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)
    val pi = launch?.let {
      PendingIntent.getActivity(ctx, id, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    var icon = ctx.resources.getIdentifier("notification_icon", "drawable", ctx.packageName)
    if (icon == 0) icon = ctx.applicationInfo.icon
    @Suppress("DEPRECATION")
    val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, channel) else Notification.Builder(ctx)
    b.setSmallIcon(icon)
      .setContentTitle(title)
      .setContentText(text)
      .setStyle(Notification.BigTextStyle().bigText(text))
      .setAutoCancel(true)
      .setColor(0xFFC6F432.toInt())
    if (pi != null) b.setContentIntent(pi)
    ctx.getSystemService(NotificationManager::class.java).notify(id, b.build())
  }

  fun postTxn(ctx: Context, amount: Double, merchant: String) {
    val s = snapshot(ctx)
    val budget = dailyBudget(s)
    val spent = spentToday(s).let { if (it == 0.0) amount else it }
    val left = budget - spent
    val text = if (budget <= 0) "Logged. Open the app to see where it went."
      else if (left >= 0) "${inr(left)} left of today's ${inr(budget)}"
      else "You're ${inr(-left)} over today's ${inr(budget)}. Easy now."
    // Unique id per payment so several in a row stack up instead of replacing each other.
    post(ctx, 1000 + (System.currentTimeMillis() % 100000).toInt(), CH_TXN, "−${inr(amount)} · $merchant", text)
  }

  fun postMorning(ctx: Context) {
    val s = snapshot(ctx)
    val budget = dailyBudget(s)
    post(ctx, 1, CH_DAILY, "☀️ Good morning! Today's budget: ${inr(budget)}",
      "Every coffee, Blinkit and Swiggy order comes out of this. Spend like you mean it.")
  }

  fun postNight(ctx: Context) {
    val s = snapshot(ctx)
    val budget = dailyBudget(s)
    val spent = spentToday(s)
    val top = if (s.optString("topDate") == today()) s.optString("topCategory", "") else ""
    val emoji = when {
      spent == 0.0 -> "🧘"
      spent <= budget -> "🏆"
      spent < budget * 2 -> "🫠"
      else -> "🚨"
    }
    post(ctx, 2, CH_DAILY, "$emoji Budget ${inr(budget)} · You spent ${inr(spent)}", roast(spent, budget, top))
  }

  // ---------------- alarms ----------------

  private fun alarmIntent(ctx: Context, action: String, code: Int): PendingIntent {
    val i = Intent(ctx, DailyAlarmReceiver::class.java).setAction(action)
    return PendingIntent.getBroadcast(ctx, code, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  private fun nextAt(hour: Int, minute: Int): Long {
    val c = Calendar.getInstance()
    c.set(Calendar.HOUR_OF_DAY, hour)
    c.set(Calendar.MINUTE, minute)
    c.set(Calendar.SECOND, 0)
    c.set(Calendar.MILLISECOND, 0)
    if (c.timeInMillis <= System.currentTimeMillis() + 5_000) c.add(Calendar.DAY_OF_YEAR, 1)
    return c.timeInMillis
  }

  fun scheduleAlarms(ctx: Context) {
    val s = snapshot(ctx)
    val am = ctx.getSystemService(AlarmManager::class.java)
    val morning = alarmIntent(ctx, ACTION_MORNING, 1)
    val night = alarmIntent(ctx, ACTION_NIGHT, 2)
    am.cancel(morning)
    am.cancel(night)
    if (!s.optBoolean("dailyOn", true)) return
    val exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()
    fun set(at: Long, pi: PendingIntent) {
      // Exact when the OS lets us; otherwise idle-safe but may drift by up to ~30 min.
      if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
      else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    }
    set(nextAt(s.optInt("morningH", 8), s.optInt("morningM", 0)), morning)
    set(nextAt(s.optInt("nightH", 21), s.optInt("nightM", 30)), night)
  }
}
