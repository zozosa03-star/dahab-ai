package com.dahab.ai

import android.Manifest
import android.content.Intent
import android.os.Bundle
import android.net.Uri
import android.provider.OpenableColumns
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

private const val API = "https://dahab-ai-new.zozosa03.workers.dev"
private val Ink = Color(0xFF073D32)
private val Gold = Color(0xFFD6AD55)
private val Paper = Color(0xFFF5F4EF)
private val http = OkHttpClient()

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) { super.onCreate(savedInstanceState); setContent { DahabApp() } }
}

private data class ChatItem(val id: String, val title: String)
private data class ChatMessage(val role: String, val text: String)
private data class ChatAttachment(val id: String, val name: String)

private suspend fun callApi(path: String, token: String = "", body: JSONObject? = null): JSONObject = withContext(Dispatchers.IO) {
    val builder = Request.Builder().url(API + path)
    if (token.isNotBlank()) builder.header("Authorization", "Bearer $token")
    if (body != null) builder.post(body.toString().toRequestBody("application/json".toMediaType()))
    val response = http.newCall(builder.build()).execute()
    val raw = response.body?.string().orEmpty()
    val json = runCatching { JSONObject(raw) }.getOrElse { JSONObject() }
    if (!response.isSuccessful) throw IllegalStateException(json.optString("error", "تعذر الاتصال بالخادم"))
    json
}

@Composable
private fun DahabApp() {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("dahab", 0) }
    var token by remember { mutableStateOf(prefs.getString("token", "") ?: "") }
    var displayName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var register by remember { mutableStateOf(false) }
    var guest by remember { mutableStateOf(false) }
    var page by remember { mutableStateOf("chat") }
    var currentId by remember { mutableStateOf("") }
    var conversations by remember { mutableStateOf(listOf<ChatItem>()) }
    var messages by remember { mutableStateOf(listOf<ChatMessage>()) }
    var attachments by remember { mutableStateOf(listOf<ChatAttachment>()) }
    var uploading by remember { mutableStateOf(false) }
    var prompt by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var speak by remember { mutableStateOf(prefs.getBoolean("speak", false)) }
    val scope = rememberCoroutineScope()
    var tts by remember { mutableStateOf<TextToSpeech?>(null) }
    DisposableEffect(Unit) { tts = TextToSpeech(context) { }; onDispose { tts?.shutdown() } }

    fun saveSession(value: String) { token = value; prefs.edit().putString("token", value).apply() }
    suspend fun loadHistory() {
        val data = callApi("/api/v2/conversations", token)
        val arr = data.optJSONArray("conversations") ?: JSONArray()
        conversations = (0 until arr.length()).map { i -> arr.getJSONObject(i).let { ChatItem(it.optString("id"), it.optString("title", "محادثة")) } }
    }
    suspend fun openChat(id: String) {
        val data = callApi("/api/v2/conversations/$id/messages", token)
        val arr = data.optJSONArray("messages") ?: JSONArray()
        messages = (0 until arr.length()).map { i -> arr.getJSONObject(i).let { ChatMessage(it.optString("role"), it.optString("content")) } }
        currentId = id; page = "chat"
    }
    val micPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) error = "تم السماح بالميكروفون. اضغط زر الإملاء مرة أخرى لبدء التحدث."
        else error = "إذن الميكروفون مرفوض. يمكنك تفعيله من إعدادات التطبيق."
    }
    val cameraPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        error = if (granted) "تم السماح بالكاميرا. لا يتم تشغيلها إلا عند اختيار ميزة التصوير." else "إذن الكاميرا مرفوض."
    }
    val notificationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        error = if (granted) "تم السماح بإشعارات النظام." else "الإشعارات متوقفة؛ ستبقى رسائل التطبيق متاحة داخله."
    }
    val speech = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val spoken = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
        if (!spoken.isNullOrBlank()) prompt = listOf(prompt, spoken).filter { it.isNotBlank() }.joinToString(" ")
    }

    val filePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        if (uri != null) scope.launch {
            uploading = true
            error = ""
            try {
                if (attachments.size >= 5) throw IllegalStateException("يمكن إرفاق 5 ملفات كحد أقصى.")
                val name = context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) cursor.getString(0) else "file"
                } ?: "file"
                val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    ?: throw IllegalStateException("تعذر قراءة الملف المحدد.")
                if (bytes.isEmpty() || bytes.size > 5 * 1024 * 1024) throw IllegalStateException("حجم الملف يجب ألا يتجاوز 5 ميغابايت.")
                val mime = context.contentResolver.getType(uri) ?: "application/octet-stream"
                val multipart = MultipartBody.Builder().setType(MultipartBody.FORM)
                    .addFormDataPart("file", name, bytes.toRequestBody(mime.toMediaType())).build()
                val request = Request.Builder().url("$API/api/v2/files")
                    .header("Authorization", "Bearer $token").post(multipart).build()
                val result = withContext(Dispatchers.IO) {
                    http.newCall(request).execute().use { response -> Pair(response.isSuccessful, response.body?.string().orEmpty()) }
                }
                val json = runCatching { JSONObject(result.second) }.getOrElse { JSONObject() }
                if (!result.first) throw IllegalStateException(json.optString("error", "تعذر رفع الملف"))
                val uploaded = json.getJSONObject("file")
                attachments = attachments + ChatAttachment(uploaded.getString("id"), uploaded.optString("file_name", name))
            } catch (e: Exception) {
                error = e.message ?: "تعذر رفع الملف"
            } finally { uploading = false }
        }
    }
    LaunchedEffect(token) {
        if (token.isNotBlank()) {
            runCatching { callApi("/api/v2/auth/me", token); loadHistory() }
                .onFailure { saveSession(""); error = it.message ?: "انتهت الجلسة؛ سجل الدخول مجدداً." }
        }
    }
    BackHandler(enabled = page != "chat" && token.isNotBlank()) { page = "chat" }

    MaterialTheme(colorScheme = lightColorScheme(primary = Ink, secondary = Gold, background = Paper)) {
        Surface(Modifier.fillMaxSize(), color = Paper) {
            if (token.isBlank()) {
                Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("دهب AI", fontSize = 34.sp, color = Ink)
                    Text("ذكاء اصطناعي للجميع", color = Color.DarkGray)
                    Spacer(Modifier.height(24.dp))
                    if (register) OutlinedTextField(displayName, { displayName = it }, label = { Text("الاسم") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(email, { email = it }, label = { Text("البريد الإلكتروني") }, modifier = Modifier.fillMaxWidth())
                    Text("استخدم Gmail فقط (@gmail.com). كلمة مرور دهب AI مختلفة عن كلمة مرور Google.", fontSize = 12.sp, color = Color.Gray)
                    OutlinedTextField(password, { password = it }, label = { Text("كلمة المرور") }, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
                    if (error.isNotBlank()) Text(error, color = Color.Red)
                    Button(onClick = { scope.launch { busy = true; error = ""; try {
                        val path = if (register) "/api/v2/auth/register" else "/api/v2/auth/login"
                        val data = callApi(path, body = JSONObject().put("email", email).put("password", password).put("displayName", displayName))
                        saveSession(data.getString("token")); loadHistory()
                    } catch (e: Exception) { error = e.message ?: "حدث خطأ" } finally { busy = false } } }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text(if (busy) "جارٍ الاتصال..." else if (register) "إنشاء حساب" else "دخول") }
                    TextButton(onClick = { register = !register }) { Text(if (register) "لدي حساب — دخول" else "إنشاء حساب جديد") }
                    OutlinedButton(onClick = { scope.launch { busy = true; try { val data = callApi("/api/v2/auth/guest", body = JSONObject()); saveSession(data.getString("token")); guest = true; loadHistory() } catch (e: Exception) { error = e.message ?: "تعذر الدخول كزائر" } finally { busy = false } } }, modifier = Modifier.fillMaxWidth()) { Text("الدخول كزائر") }
                }
            } else {
                Column(Modifier.fillMaxSize()) {
                    Row(Modifier.fillMaxWidth().background(Ink).padding(10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                        IconButton(onClick = { page = "history"; scope.launch { runCatching { loadHistory() }.onFailure { error = it.message ?: "" } } }) { Icon(Icons.Default.History, null, tint = Gold) }
                        Text("دهب AI", color = Paper, fontSize = 20.sp)
                        Row {
                            IconButton(onClick = { page = "settings" }) { Icon(Icons.Default.Settings, null, tint = Gold) }
                            IconButton(onClick = { page = "account" }) { Icon(Icons.Default.AccountCircle, null, tint = Gold) }
                        }
                    }
                    when (page) {
                        "history" -> Column(Modifier.padding(16.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) { IconButton(onClick = { page = "chat" }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, null) }; Text("محادثاتي") }
                            Button(onClick = { scope.launch { try { val d = callApi("/api/v2/conversations", token, JSONObject().put("title", "محادثة جديدة")); currentId = d.optString("id"); messages = emptyList(); page = "chat"; loadHistory() } catch (e: Exception) { error = e.message ?: "" } } }) { Text("محادثة جديدة") }
                            LazyColumn { items(conversations) { c -> ListItem(headlineContent = { Text(c.title) }, modifier = Modifier.clickable { scope.launch { runCatching { openChat(c.id) }.onFailure { error = it.message ?: "" } } }) } }
                        }
                        "settings" -> Column(Modifier.padding(20.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) { IconButton(onClick = { page = "chat" }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, null) }; Text("الإعدادات") }
                            Row(verticalAlignment = Alignment.CenterVertically) { Text("قراءة الردود بصوت عربي", Modifier.weight(1f)); Switch(speak, { speak = it; prefs.edit().putBoolean("speak", it).apply() }) }
                            Button(onClick = { micPermission.launch(Manifest.permission.RECORD_AUDIO) }, modifier = Modifier.fillMaxWidth()) { Text("إذن الميكروفون") }
                            Button(onClick = { cameraPermission.launch(Manifest.permission.CAMERA) }, modifier = Modifier.fillMaxWidth()) { Text("إذن الكاميرا") }
                            Button(onClick = { notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS) }, modifier = Modifier.fillMaxWidth()) { Text("إذن الإشعارات") }
                            Text("الملفات والصور تُختار يدوياً عند إرفاقها. لا نطلب صلاحية الوصول الشامل للملفات.", fontSize = 12.sp)
                        }
                        "account" -> Column(Modifier.padding(20.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) { IconButton(onClick = { page = "chat" }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, null) }; Text("الحساب") }
                            Text(if (guest) "وضع الزائر" else "حساب دهب AI")
                            Button(onClick = { saveSession(""); messages = emptyList(); conversations = emptyList(); currentId = ""; page = "chat"; guest = false }, modifier = Modifier.fillMaxWidth()) { Text("تسجيل الخروج") }
                        }
                        else -> Column(Modifier.weight(1f).padding(12.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("محادثة خاصة", color = Ink)
                                TextButton(onClick = { scope.launch { runCatching { loadHistory(); page = "history" }.onFailure { error = it.message ?: "" } } }) { Text("المحادثات") }
                            }
                            LazyColumn(Modifier.weight(1f), reverseLayout = false) { items(messages) { m ->
                                Card(Modifier.fillMaxWidth().padding(vertical = 4.dp), colors = CardDefaults.cardColors(containerColor = if (m.role == "assistant") Color.White else Color(0xFFE7E0CE))) {
                                    Text((if (m.role == "assistant") "دهب: " else "أنت: ") + m.text, Modifier.padding(12.dp))
                                }
                            } }
                            if (error.isNotBlank()) Text(error, color = Color.Red, fontSize = 12.sp)
                            if (attachments.isNotEmpty()) Text("المرفقات: " + attachments.joinToString("، ") { it.name }, color = Ink, fontSize = 12.sp)
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconButton(enabled = !uploading && !busy, onClick = { filePicker.launch(arrayOf("*/*")) }) { Icon(Icons.Default.AttachFile, null, tint = Ink) }
                                IconButton(onClick = { val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar").putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM); if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED) runCatching { speech.launch(intent) }.onFailure { error = "خدمة الإملاء غير متاحة" } else micPermission.launch(Manifest.permission.RECORD_AUDIO) }) { Icon(Icons.Default.Mic, null, tint = Ink) }
                                BasicTextField(prompt, { prompt = it }, Modifier.weight(1f).background(Color.White, RoundedCornerShape(14.dp)).padding(12.dp), decorationBox = { inner -> if (prompt.isEmpty()) Text("اكتب رسالتك...", color = Color.Gray); inner() })
                                IconButton(enabled = !busy && !uploading && (prompt.isNotBlank() || attachments.isNotEmpty()), onClick = { scope.launch { val text = prompt.trim(); val selectedFiles = attachments.toList(); if (text.isEmpty() && selectedFiles.isEmpty()) return@launch; busy = true; error = ""; try {
                                    if (currentId.isBlank()) { val c = callApi("/api/v2/conversations", token, JSONObject().put("title", text.take(48).ifBlank { "ملفات مرفقة" })); currentId = c.getString("id") }
                                    val fileNames = selectedFiles.joinToString("، ") { it.name }
                                    messages = messages + ChatMessage("user", listOf(text, if (fileNames.isNotBlank()) "📎 $fileNames" else "").filter { it.isNotBlank() }.joinToString("\\n")); prompt = ""
                                    val fileIds = JSONArray().apply { selectedFiles.forEach { put(it.id) } }
                                    val data = callApi("/api/v2/chat", token, JSONObject().put("conversationId", currentId).put("message", text).put("fileIds", fileIds))
                                    attachments = emptyList()
                                    val answer = data.optString("reply", "لم يصل رد")
                                    messages = messages + ChatMessage("assistant", answer)
                                    if (speak) tts?.speak(answer, TextToSpeech.QUEUE_FLUSH, null, "dahab-reply")
                                    loadHistory()
                                } catch (e: Exception) { error = e.message ?: "تعذر إرسال الرسالة" } finally { busy = false } } }) { Icon(Icons.Default.Send, null, tint = Ink) }
                            }
                        }
                    }
                }
            }
        }
    }
}
