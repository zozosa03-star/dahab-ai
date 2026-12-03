package com.dahabai.app

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

private const val API_BASE = "https://dahab-ai-api.zozosa03.workers.dev"

class DahabApi {
    private fun request(path: String, method: String = "GET", token: String? = null, body: JSONObject? = null): JSONObject {
        val connection = (URL(API_BASE + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 15_000
            readTimeout = 60_000
            setRequestProperty("Accept", "application/json")
            if (token != null) setRequestProperty("Authorization", "Bearer $token")
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
        }
        try {
            if (body != null) connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val response = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val json = runCatching { JSONObject(response) }.getOrElse { JSONObject() }
            if (status !in 200..299) throw IllegalStateException(json.optString("error").ifBlank { "خطأ اتصال ($status)" })
            return json
        } finally { connection.disconnect() }
    }

    fun login(password: String): String =
        request("/api/login", "POST", body = JSONObject().put("password", password)).getString("token")

    fun projects(token: String): List<Project> {
        val rows = request("/api/projects", token = token).optJSONArray("projects") ?: JSONArray()
        return (0 until rows.length()).mapNotNull { i ->
            rows.optJSONObject(i)?.let { Project(it.optString("id"), it.optString("title"), it.optString("description")) }
        }
    }

    fun createProject(token: String, title: String, description: String) {
        request("/api/projects", "POST", token, JSONObject().put("title", title).put("description", description))
    }

    fun chat(token: String, messages: List<ChatLine>, projectId: String?): String {
        val rows = JSONArray()
        messages.takeLast(12).forEach { rows.put(JSONObject().put("role", it.role).put("content", it.content)) }
        val body = JSONObject().put("messages", rows)
        if (projectId != null) body.put("projectId", projectId)
        return request("/api/chat", "POST", token, body).getString("reply")
    }

    fun generateCode(token: String, prompt: String): String =
        request("/api/code", "POST", token, JSONObject().put("prompt", prompt)).optString("code")
}
