package com.dahabai.app

import android.os.Bundle
import androidx.activity.ComponentActivity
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
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private val Ink = Color(0xFF0B0B0D)
private val Panel = Color(0xFF171613)
private val Gold = Color(0xFFD7B56D)
private val Cream = Color(0xFFF4F0E7)
private val Muted = Color(0xFFAAA394)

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
                Text("متصل", color = Gold, style = MaterialTheme.typography.labelSmall)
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
                    Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = draft, onValueChange = { draft = it }, modifier = Modifier.weight(1f), placeholder = { Text("اكتب رسالتك...") }, maxLines = 4)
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
