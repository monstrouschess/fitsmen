package expo.modules.fitsmenfocuslock

import android.content.Context
import org.json.JSONObject

/**
 * The offline halal recipe library (Wikibooks Cookbook, CC BY-SA 4.0) in assets/recipes, built by tools/recipes/build.mjs.
 * index.json is one compact row per recipe for filtering; NN.json (40 shards) hold the full recipes. Read-only, offline.
 */
object RecipeDb {
  @Volatile private var index: String? = null
  private val shards = HashMap<Int, JSONObject>()

  fun index(c: Context): String {
    index?.let { return it }
    val s = try { c.assets.open("recipes/index.json").bufferedReader().readText() } catch (_: Exception) { "" }
    index = s
    return s
  }

  /** One recipe as JSON, or null. */
  @Synchronized fun recipe(c: Context, id: Int): String? {
    if (id < 0) return null
    val n = id % 40
    val shard = shards[n] ?: try {
      JSONObject(c.assets.open("recipes/%02d.json".format(n)).bufferedReader().readText()).also { shards[n] = it }
    } catch (_: Exception) { return null }
    return shard.optJSONObject(id.toString())?.toString()
  }
}
