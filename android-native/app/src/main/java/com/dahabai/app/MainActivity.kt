package com.dahabai.app

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import java.util.Locale
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.core.content.ContextCompat

private val Ink = Color(0xFF0B0B0D)
private val Panel = Color(0xFF171613)
private val Gold = Color(0xFFD7B56D)
private val Cream = Color(0xFFF4F0E7)
private val Muted = Color(0xFFAAA394)


private class DahabVoiceAssistant(
    context: Context,
    private val onRecognized: (String) -> Unit,
    private val onListeningChanged: (Boolean) -> Unit
) {
    private val recognizer: SpeechRecognizer? =
        if (SpeechRecognizer.isRecognitionAvailable(context)) SpeechRecognizer.createSpeechRecognizer(context) else null
    @Volatile private var ttsReady = false
    private lateinit var tts: TextToSpeech

    init {
        tts = TextToSpeech(context) { status ->
            if (status == TextToSpeech.SUCCESS) {
                tts.setLanguage(Locale("ar"))
                ttsReady = true
            }
        }
        recognizer?.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) { onListeningChanged(true) }
            override fun onBeginningOfSpeech() { onListeningChanged(true) }
            override fun onRmsChanged(rmsdB: Float) = Unit
            override fun onBufferReceived(buffer: ByteArray?) = Unit
            override fun onEndOfSpeech() { onListeningChanged(false) }
            override fun onError(error: Int) { onListeningChanged(false) }
            override fun onResults(results: Bundle?) {
                onListeningChanged(false)
                val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                if (!text.isNullOrBlank()) onRecognized(text)
            }
            override fun onPartialResults(partialResults: Bundle?) = Unit
            override fun onEvent(eventType: Int, params: Bundle?) = Unit
        })
    }

    fun start() {
        val speechRecognizer = recognizer ?: run {
            onListeningChanged(false)
            return
        }
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar")
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "ar")
            putExtra(RecognizerIntent.EXTRA_PROMPT, "احكي لدهب AI")
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        }
        onListeningChanged(true)
        speechRecognizer.startListening(intent)
    }

    fun stopListening() {
        recognizer?.stopListening()
        onListeningChanged(false)
    }

    fun speak(text: String) {
        if (ttsReady && text.isNotBlank()) tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "dahab-ai-reply")
    }

    fun stopSpeaking() { tts.stop() }

    fun release() {
        recognizer?.destroy()
        tts.stop()
        tts.shutdown()
    }
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { DahabTheme { DahabApp() } }
    }
}

@Composable
private fun DahabTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Gold, onPrimary = Ink, background = Ink, surface = Panel,
            onBackground = Cream, onSurface = Cream, secondary = Gold
        ),
        content = content
    )
}

data class ChatLine(val role: String, val content: String)
data class Project(val id: String, val title: String, val description: String)

class DahabViewModel : ViewModel() {
    private val api = DahabApi()
    var health by mutableStateOf<ApiHealth?>(null)
        private set

    init { refreshHealth() }

    fun refreshHealth() = viewModelScope.launch {
        health = withContext(Dispatchers.IO) { api.health() }
    }

    var token by mutableStateOf("")
        private set
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf("")
        private set
    var projects by mutableStateOf<List<Project>>(emptyList())
        private set
    var messages by mutableStateOf<List<ChatLine>>(emptyList())
        private set
    var generatedCode by mutableStateOf("")
        private set
    var loggedIn by mutableStateOf(false)
        private set

    fun login(password: String) = viewModelScope.launch {
        busy = true; error = ""
        runCatching { withContext(Dispatchers.IO) { api.login(password) } }
            .onSuccess { token = it; loggedIn = true; loadProjects() }
            .onFailure { error = it.message ?: "تعذّر تسجيل الدخول" }
        busy = false
    }

    fun logout() { token = ""; loggedIn = false; messages = emptyList(); projects = emptyList() }

    fun loadProjects() = viewModelScope.launch {
        if (token.isBlank()) return@launch
        runCatching { withContext(Dispatchers.IO) { api.projects(token) } }
            .onSuccess { projects = it }
            .onFailure { error = it.message ?: "تعذّر تحميل المشاريع" }
    }

    fun createProject(title: String, description: String) = viewModelScope.launch {
        if (title.isBlank()) return@launch
        busy = true; error = ""
        runCatching { withContext(Dispatchers.IO) { api.createProject(token, title, description) } }
            .onSuccess { loadProjects() }
            .onFailure { error = it.message ?: "تعذّر إنشاء المشروع" }
        busy = false
    }

    fun sendMessage(text: String, projectId: String?) = viewModelScope.launch {
        if (text.isBlank()) return@launch
        messages = messages + ChatLine("user", text)
        busy = true; error = ""
        runCatching { withContext(Dispatchers.IO) { api.chat(token, messages.takeLast(12), projectId) } }
            .onSuccess { messages = messages + ChatLine("assistant", it) }
            .onFailure { error = it.message ?: "تعذّر الاتصال بالمساعد" }
        busy = false
    }

    fun generateCode(prompt: String) = viewModelScope.launch {
        if (prompt.isBlank()) return@launch
        busy = true; error = ""; generatedCode = ""
        runCatching { withContext(Dispatchers.IO) { api.generateCode(token, prompt) } }
            .onSuccess { generatedCode = it }
            .onFailure { error = it.message ?: "تعذّر توليد الكود" }
        busy = false
    }
}

@Composable
private fun DahabApp(vm: DahabViewModel = viewModel()) {
    if (!vm.loggedIn) LoginScreen(vm)
    else MainScreen(vm)
}

@Composable
private fun LoginScreen(vm: DahabViewModel) {
    var password by remember { mutableStateOf("") }
    Box(Modifier.fillMaxSize().background(Ink).padding(24.dp), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Brand()
            Text("مساحة الذكاء الاصطناعي الخاصة بك", color = Muted, style = MaterialTheme.typography.bodyMedium)
            OutlinedTextField(
                value = password, onValueChange = { password = it }, modifier = Modifier.fillMaxWidth(),
                label = { Text("كلمة مرور المالك") }, singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password)
            )
            if (vm.error.isNotBlank()) ErrorText(vm.error)
            GoldButton("تسجيل الدخول", vm.busy, Modifier.fillMaxWidth()) { vm.login(password) }
            Text("اتصال آمن بخادم دهب AI", color = Muted, style = MaterialTheme.typography.labelSmall)
        }
    }
}

@Composable
private fun MainScreen(vm: DahabViewModel) {
    var tab by remember { mutableStateOf("chat") }
    var selectedProject by remember { mutableStateOf<String?>(null) }
    var draft by remember { mutableStateOf("") }
    var projectTitle by remember { mutableStateOf("") }
    var projectDescription by remember { mutableStateOf("") }
    var codePrompt by remember { mutableStateOf("") }
    var listening by remember { mutableStateOf(false) }
    var speakReplies by remember { mutableStateOf(true) }
    val context = LocalContext.current
    val onRecognized by rememberUpdatedState<(String) -> Unit>({ recognized -> draft = recognized })
    val voice = remember(context) {
        DahabVoiceAssistant(context, { onRecognized(it) }, { listening = it })
    }
    DisposableEffect(voice) { onDispose { voice.release() } }
    val microphonePermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) voice.start()
    }
    LaunchedEffect(vm.messages.size, speakReplies) {
        val latest = vm.messages.lastOrNull()
        if (speakReplies && latest?.role == "assistant") voice.speak(latest.content)
    }
    Scaffold(
        containerColor = Ink,
        bottomBar = {
            NavigationBar(containerColor = Panel, contentColor = Cream) {
                NavigationBarItem(selected = tab == "chat", onClick = { tab = "chat" }, icon = { Icon(Icons.Rounded.Chat, null) }, label = { Text("المساعد") })
                NavigationBarItem(selected = tab == "projects", onClick = { tab = "projects"; vm.loadProjects() }, icon = { Icon(Icons.Rounded.Folder, null) }, label = { Text("مشاريعي") })
                NavigationBarItem(selected = tab == "code", onClick = { tab = "code" }, icon = { Icon(Icons.Rounded.Code, null) }, label = { Text("البرمجة") })
                NavigationBarItem(selected = tab == "settings", onClick = { tab = "settings" }, icon = { Icon(Icons.Rounded.Settings, null) }, label = { Text("الإعدادات") })
            }
        }
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(horizontal = 18.dp)) {
            Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                Brand(compact = true)
                Text(vm.health?.summary ?: "عم نفحص الاتصال...", color = if (vm.health?.reachable == true) Gold else Color(0xFFFF9F91), style = MaterialTheme.typography.labelSmall)
            }
            when (tab) {
                "chat" -> {
                    Text("شو بدك ننجز اليوم؟", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                    Text("مساعدك الذكي لبناء المشاريع والبرامج", color = Muted)
                    Spacer(Modifier.height(12.dp))
                    ProjectPicker(vm.projects, selectedProject) { selectedProject = it }
                    LazyColumn(Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(vertical = 12.dp)) {
                        items(vm.messages) { line -> ChatBubble(line) }
                        if (vm.busy) item { Text("دهب AI عم يجهّز الرد...", color = Gold) }
                    }
                    if (vm.error.isNotBlank()) ErrorText(vm.error)
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.End) {
                        Text(if (listening) "عم اسمعك..." else "الردود الصوتية", color = Muted, style = MaterialTheme.typography.labelSmall)
                        Switch(checked = speakReplies, onCheckedChange = { speakReplies = it })
                        IconButton(onClick = { voice.stopSpeaking() }) { Icon(Icons.Rounded.VolumeOff, "إيقاف الصوت", tint = Muted) }
                    }
                    Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = draft, onValueChange = { draft = it }, modifier = Modifier.weight(1f), placeholder = { Text("اكتب رسالتك...") }, maxLines = 4)
                        IconButton(
                            onClick = {
                                if (listening) voice.stopListening()
                                else if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) voice.start()
                                else microphonePermission.launch(Manifest.permission.RECORD_AUDIO)
                            }
                        ) {
                            Icon(if (listening) Icons.Rounded.MicOff else Icons.Rounded.Mic, if (listening) "إيقاف الاستماع" else "تحدث", tint = if (listening) Color(0xFFFF8A80) else Gold)
                        }
                        IconButton(onClick = { vm.sendMessage(draft, selectedProject); draft = "" }, enabled = !vm.busy && draft.isNotBlank()) { Icon(Icons.Rounded.Send, "إرسال", tint = Gold) }
                    }
                    Spacer(Modifier.height(8.dp))
                }
                "projects" -> {
                    Text("مشاريعي", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                    Text("المشاريع المحفوظة على خادمك", color = Muted)
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(projectTitle, { projectTitle = it }, Modifier.fillMaxWidth(), label = { Text("اسم المشروع") }, singleLine = true)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(projectDescription, { projectDescription = it }, Modifier.fillMaxWidth(), label = { Text("وصف مختصر") }, minLines = 2)
                    GoldButton("إنشاء مشروع", vm.busy, Modifier.fillMaxWidth()) { vm.createProject(projectTitle, projectDescription); projectTitle = ""; projectDescription = "" }
                    Spacer(Modifier.height(14.dp))
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                        items(vm.projects) { project ->
                            Card(colors = CardDefaults.cardColors(containerColor = Panel), modifier = Modifier.fillMaxWidth().clickable { selectedProject = project.id; tab = "chat" }) {
                                Column(Modifier.padding(15.dp)) {
                                    Text(project.title, color = Gold, fontWeight = FontWeight.Bold)
                                    if (project.description.isNotBlank()) Text(project.description, color = Muted)
                                    Text("اضغط لربط محادثتك بهذا المشروع", color = Muted, style = MaterialTheme.typography.labelSmall)
                                }
                            }
                        }
                    }
                }
                "code" -> {
                    Text("استوديو البرمجة", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                    Text("اطلب كتابة كود من محرك دهب AI", color = Muted)
                    Spacer(Modifier.height(14.dp))
                    OutlinedTextField(codePrompt, { codePrompt = it }, Modifier.fillMaxWidth(), label = { Text("اشرح البرنامج أو الميزة المطلوبة") }, minLines = 4)
                    GoldButton("توليد الكود", vm.busy, Modifier.fillMaxWidth()) { vm.generateCode(codePrompt) }
                    if (vm.error.isNotBlank()) ErrorText(vm.error)
                    if (vm.generatedCode.isNotBlank()) {
                        Text("النتيجة", color = Gold, fontWeight = FontWeight.Bold)
                        Card(colors = CardDefaults.cardColors(containerColor = Panel)) { Text(vm.generatedCode, Modifier.padding(12.dp), color = Cream) }
                    }
                }
                else -> {
                    Text("الإعدادات", style = MaterialTheme.typography.headlineSmall)
                    Text("دهب AI • إصدار Android الأصلي", color = Muted)
                    Spacer(Modifier.height(12.dp))
                    Text("فحص الخدمات", color = Gold, fontWeight = FontWeight.Bold)
                    Text(vm.health?.summary ?: "جارٍ فحص الخادم...", color = Cream)
                    vm.health?.let { status ->
                        Text("واجهة API: ${if (status.reachable) "تعمل" else "لا تستجيب"}", color = if (status.reachable) Gold else Color(0xFFFF9F91))
                        Text("قاعدة البيانات D1: ${if (status.databaseConfigured) "مربوطة" else "غير مربوطة"}", color = Cream)
                        Text("مصادقة المالك: ${if (status.authenticationConfigured) "مهيأة" else "غير مهيأة"}", color = Cream)
                        Text("محرك الذكاء الاصطناعي: ${if (status.aiConfigured) "مربوط" else "غير مربوط"}", color = Cream)
                        if (status.error.isNotBlank()) ErrorText(status.error)
                    }
                    Spacer(Modifier.height(10.dp))
                    GoldButton("إعادة فحص الاتصال", false, Modifier.fillMaxWidth()) { vm.refreshHealth() }
                    Spacer(Modifier.height(20.dp))
                    GoldButton("تسجيل الخروج", false, Modifier.fillMaxWidth()) { vm.logout() }
                }
            }
        }
    }
}

@Composable
private fun ProjectPicker(projects: List<Project>, selected: String?, onSelect: (String?) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(onClick = { expanded = true }) {
            Text(projects.firstOrNull { it.id == selected }?.title ?: "محادثة عامة")
            Icon(Icons.Rounded.ExpandMore, null)
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            DropdownMenuItem(text = { Text("محادثة عامة") }, onClick = { onSelect(null); expanded = false })
            projects.forEach { project -> DropdownMenuItem(text = { Text(project.title) }, onClick = { onSelect(project.id); expanded = false }) }
        }
    }
}

@Composable
private fun ChatBubble(line: ChatLine) {
    val user = line.role == "user"
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = if (user) Color(0xFF282116) else Panel),
        shape = RoundedCornerShape(14.dp)
    ) {
        Column(Modifier.padding(13.dp)) {
            Text(if (user) "أنت" else "دهب AI", color = Gold, style = MaterialTheme.typography.labelMedium)
            Spacer(Modifier.height(4.dp))
            Text(line.content, color = Cream)
        }
    }
}

@Composable
private fun Brand(compact: Boolean = false) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Surface(color = Gold, shape = RoundedCornerShape(13.dp)) {
            Text("ذ", Modifier.padding(horizontal = 13.dp, vertical = 5.dp), color = Ink, fontWeight = FontWeight.Black, style = MaterialTheme.typography.headlineSmall)
        }
        Column {
            Text("دهب AI", color = Cream, fontWeight = FontWeight.Bold)
            if (!compact) Text("DAHAB INTELLIGENCE", color = Muted, style = MaterialTheme.typography.labelSmall)
        }
    }
}

@Composable
private fun GoldButton(text: String, loading: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Button(onClick = onClick, enabled = !loading, modifier = modifier, colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Ink)) {
        if (loading) CircularProgressIndicator(Modifier.size(18.dp), color = Ink, strokeWidth = 2.dp)
        else Text(text, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun ErrorText(message: String) {
    Text(message, color = Color(0xFFFF9F91), textAlign = TextAlign.Start, modifier = Modifier.fillMaxWidth(), style = MaterialTheme.typography.bodySmall)
}
