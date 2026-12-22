package expo.modules.smsreader

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony

class SmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
    if (parts.isEmpty()) return
    // Long SMS arrive in several parts from the same sender.
    val sender = parts[0].displayOriginatingAddress ?: ""
    val body = parts.joinToString("") { it.displayMessageBody ?: "" }
    // Receive time, like the inbox's `date` column. The PDU timestamp is when the bank's SMS centre sent it,
    // which can be hours earlier (phone off, no signal) and would file the payment under the wrong day.
    val date = System.currentTimeMillis()

    Paisa.handleIncoming(context, sender, body, date, kind = "sms", chat = false)
  }
}

class DailyAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Paisa.ACTION_MORNING -> Paisa.postMorning(context)
      Paisa.ACTION_NIGHT -> Paisa.postNight(context)
    }
    // One-shot alarms: book tomorrow's.
    Paisa.scheduleAlarms(context)
  }
}

class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    Paisa.scheduleAlarms(context)
  }
}

/**
 * Minimal debit detector for the instant notification. The JS parser (src/lib/parser.ts) is the
 * source of truth and re-reads the inbox when the app opens.
 */
object QuickParse {
  private val ignore = Regex(
    "\\botp\\b|one[\\s-]?time[\\s-]?password|verification code|will be (debited|deducted|charged)|\\bis due\\b|minimum (amount )?due|total (amount )?due|requested (money|rs|inr|₹)|has requested|\\b(failed|declined|unsuccessful)\\b|pre-?approved|apply now|loan of up to",
    RegexOption.IGNORE_CASE
  )
  private val debit = Regex("\\b(debited|spent|sent|paid|withdrawn|purchase|deducted|txn of|transaction of)", RegexOption.IGNORE_CASE)
  private val credit = Regex("\\b(credited|received|deposited|refund)", RegexOption.IGNORE_CASE)
  private val amount = Regex("(?:rs\\.?|inr|₹)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)", RegexOption.IGNORE_CASE)
  private val sbiAmount = Regex("debited\\s+(?:by|for|with)\\s+([0-9][0-9,]*(?:\\.[0-9]{1,2})?)", RegexOption.IGNORE_CASE)
  private val merchants = listOf(
    Regex("UPI/P2[MA]/\\d+/([^/\\n]+?)(?=\\s+not you|\\s*[\\n/]|$)", RegexOption.IGNORE_CASE),
    Regex(";\\s*([A-Za-z0-9 &'._*-]+?)\\s+credited", RegexOption.IGNORE_CASE),
    Regex("trf to\\s+([A-Za-z0-9 &'._*-]+?)\\s+(?:Ref\\w*|on)\\b", RegexOption.IGNORE_CASE),
    Regex("\\bat\\s+([A-Za-z0-9][A-Za-z0-9 &'._*-]{1,30}?)(?=\\s+(?:on|via|ref|txn|avl)\\b|[.,;\\n]|$)", RegexOption.IGNORE_CASE),
    Regex("\\bto\\s+(?:VPA\\s+)?([A-Za-z0-9][A-Za-z0-9 &'._@*-]{1,30}?)(?=\\s+(?:on|via|ref|upi|txn|successful|successfully)\\b|[,;\\n(]|\\.\\s|$)", RegexOption.IGNORE_CASE),
  )

  // Same rules as rejectReason() in src/lib/parser.ts: a bank/payment-app sender or a masked account,
  // no marketing, rupees not points.
  private val accountMask = Regex(
    "\\b(?:a/?c|acct|account|card|ac)\\b[^.\\n]{0,25}?(?:[x*]+\\s*\\d{3,6}\\b|ending\\s*(?:with|in)?\\s*\\d{3,6}\\b|no\\.?\\s*[x*]*\\d{3,6}\\b)|\\b[x*]{2,}\\d{3,6}\\b",
    RegexOption.IGNORE_CASE
  )
  private const val UNIT = "(?:reward\\s+)?(?:points?|pts|coins?|supercoins?|neucoins?|miles|gems|stars)"
  private val nonRupee = Regex(
    "\\d[\\d,]*\\s*$UNIT\\b[^.\\n]{0,40}\\b(?:debited|credited|redeemed|deducted|added|used|transferred|expir)|" +
      "\\b(?:debited|credited|redeemed|deducted|added|used)\\b[^.\\n]{0,30}?\\d[\\d,]*\\s*$UNIT\\b",
    RegexOption.IGNORE_CASE
  )
  private val promo = Regex(
    "\\b(?:offers?|deals?|discount|coupon|promo ?code|use code|vouchers?|cashback (?:offer|up ?to|on)|get (?:up ?to |flat )?(?:rs\\.?|inr|₹)\\s*\\d|(?:flat|up ?to|upto|worth|save|win|extra)\\s*(?:rs\\.?|inr|₹)\\s*\\d|t\\s*&\\s*c|tnc|hurry|limited (?:time|period)|last (?:day|chance)|expir(?:es|ing)|shop now|order now|book now|buy now|grab|unlock|lucky|winners?|you(?:'ve| have)? won|congratulations|bonus|jackpot|free)\\b|\\d+\\s*%\\s*off\\b",
    RegexOption.IGNORE_CASE
  )
  private val reminder = Regex(
    "\\b(?:scheduled|due|set) (?:to be|for) (?:debit|deduct|charg)|\\bwill be auto-?debited|\\breminder\\b|\\bupcoming\\b",
    RegexOption.IGNORE_CASE
  )
  private val dlt = Regex("^(?:[A-Z]{2}-)?([A-Z0-9]{3,9})(?:-([A-Z]))?$", RegexOption.IGNORE_CASE)
  private val bankName = Regex(
    "hdfc|icici|\\bsbi|state bank|axis|kotak|yes ?bank|yesbnk|idfc|indus|\\bpnb|punjab national|bank of baroda|bobank|canara|canbnk|union ?b|federal|fedbnk|aubank|au small|rbl|paytm|pytm|jupiter|fi\\.money|slice|onecard|amex|american express|stanchart|scbank|hsbc|citi|indbnk|boiind|\\bbank\\b",
    RegexOption.IGNORE_CASE
  )

  fun isBankSender(sender: String): Boolean {
    val s = sender.trim()
    if (s.isEmpty()) return false
    if (bankName.containsMatchIn(s)) return true
    val entity = dlt.matchEntire(s)?.groupValues?.get(1) ?: return false
    return Regex("(?:BNK|BANK|BK|BKG|CRD|UPI|TXN|INB)$|^(?:BOB|PNB|SBI|IPPB)", RegexOption.IGNORE_CASE).containsMatchIn(entity)
  }

  private fun isPromotionalSender(sender: String): Boolean =
    sender.contains('-') && dlt.matchEntire(sender.trim())?.groupValues?.get(2)?.uppercase() == "P"

  /** [trusted]: the alert came from an allowlisted bank/UPI app itself, not from SMS or a chat app. */
  fun debit(sender: String, body: String, trusted: Boolean = false): Pair<Double, String>? {
    if (Regex("^\\+?\\d{10,13}$").matches(sender.replace(" ", ""))) return null
    if (isPromotionalSender(sender)) return null
    if (ignore.containsMatchIn(body) || reminder.containsMatchIn(body)) return null
    if (nonRupee.containsMatchIn(body)) return null
    val masked = accountMask.containsMatchIn(body)
    if (promo.containsMatchIn(body) && !masked) return null
    if (!trusted && !masked && !isBankSender(sender)) return null
    if (Regex("\\b(paid|sent|transferred) you\\b", RegexOption.IGNORE_CASE).containsMatchIn(body)) return null
    val d = debit.find(body)?.range?.first ?: return null
    val c = credit.find(body)?.range?.first
    if (c != null && c < d) return null

    var amt: Double? = null
    for (m in amount.findAll(body)) {
      val before = body.substring(maxOf(0, m.range.first - 25), m.range.first).lowercase()
      if (Regex("(bal(ance)?|avl|available|limit|outstanding)[\\s:.-]*(is|of)?[\\s:.-]*$").containsMatchIn(before)) continue
      amt = m.groupValues[1].replace(",", "").toDoubleOrNull()
      if (amt != null && amt > 0) break
    }
    if (amt == null) amt = sbiAmount.find(body)?.groupValues?.get(1)?.replace(",", "")?.toDoubleOrNull()
    if (amt == null || amt <= 0) return null

    var name = "a payment"
    for (re in merchants) {
      val m = re.find(body) ?: continue
      var cand = m.groupValues[1].trim()
      if (cand.contains("@")) cand = cand.substringBefore("@").replace(Regex("[._-]+"), " ")
      if (cand.length < 2 || Regex("^(a/c|ac|acct|account|card|your|rs|inr)\\b", RegexOption.IGNORE_CASE).containsMatchIn(cand)) continue
      cand = cand.replace(Regex("\\b(upi|vpa)\\b", RegexOption.IGNORE_CASE), "").trim()
      if (cand.length < 2) continue
      name = if (cand == cand.uppercase() || cand == cand.lowercase()) cand.lowercase().split(" ").joinToString(" ") { w -> w.replaceFirstChar { it.uppercase() } } else cand
      break
    }
    return Pair(amt, name.take(28))
  }
}
