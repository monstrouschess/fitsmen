package expo.modules.fitsmenfocuslock

import android.content.Context

/**
 * The offline Australia + New Zealand product list (Open Food Facts, ODbL) shipped in assets/fooddb: 100 sorted shards
 * keyed by the last two digits of the barcode. A lookup reads one small shard; nothing goes online.
 */
object FoodDb {
  private var cacheKey = -1
  private var cache: List<String> = emptyList()

  fun norm(code: String) = code.filter { it.isDigit() }.trimStart('0')

  @Synchronized
  fun lookup(c: Context, raw: String): String? {
    val code = norm(raw)
    if (code.length < 6) return null
    val shard = code.takeLast(2).toInt()
    if (shard != cacheKey) {
      cache = try { c.assets.open("fooddb/%02d.tsv".format(shard)).bufferedReader().readLines() } catch (_: Exception) { emptyList() }
      cacheKey = shard
    }
    val key = "$code\t"
    var lo = 0; var hi = cache.size - 1
    while (lo <= hi) {   // shards are sorted, so binary search
      val mid = (lo + hi) ushr 1
      val line = cache[mid]
      when {
        line.startsWith(key) -> return line
        line < key -> lo = mid + 1
        else -> hi = mid - 1
      }
    }
    return null
  }

  fun meta(c: Context): String = try { c.assets.open("fooddb/meta.json").bufferedReader().readText() } catch (_: Exception) { "{}" }
}
