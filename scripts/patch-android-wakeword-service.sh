
#!/usr/bin/env bash
set -euo pipefail

echo "Installing Hey ABC native wake-word service..."

python3 <<'PY'
from pathlib import Path
import re
import xml.etree.ElementTree as ET

ROOT = Path("android")
APP = ROOT / "app"
SRC = APP / "src/main"
JAVA = SRC / "java"
ROOT_GRADLE = ROOT / "build.gradle"
APP_GRADLE = APP / "build.gradle"
MANIFEST = SRC / "AndroidManifest.xml"

for file in (ROOT_GRADLE, APP_GRADLE, MANIFEST):
    if not file.exists():
        raise SystemExit(f"ERROR: Missing {file}")

# -------------------------------------------------
# 1. Enable Kotlin compiler in the generated project
# -------------------------------------------------

root_gradle = ROOT_GRADLE.read_text()
app_gradle = APP_GRADLE.read_text()

kotlin_classpath = (
    "classpath 'org.jetbrains.kotlin:kotlin-gradle-plugin:2.0.21'"
)

if "kotlin-gradle-plugin" not in root_gradle:
    dep_match = re.search(
        r'buildscript\s*\{[\s\S]*?\bdependencies\s*\{',
        root_gradle
    )
    if not dep_match:
        raise SystemExit(
            "ERROR: Cannot find buildscript dependencies in root build.gradle"
        )

    pos = dep_match.end()
    root_gradle = (
        root_gradle[:pos] +
        "\n        " + kotlin_classpath +
        root_gradle[pos:]
    )

if not re.search(
    r'apply\s+plugin\s*:\s*[\'"]kotlin-android[\'"]',
    app_gradle
):
    if "com.android.application" not in app_gradle:
        raise SystemExit(
            "ERROR: Cannot find Android application plugin."
        )

    app_gradle = (
        "apply plugin: 'kotlin-android'\n" + app_gradle
    )

ROOT_GRADLE.write_text(root_gradle)
APP_GRADLE.write_text(app_gradle)

# -------------------------------------------------
# 2. Locate MainActivity
# -------------------------------------------------

main_files = (
    list(JAVA.rglob("MainActivity.kt")) +
    list(JAVA.rglob("MainActivity.java"))
)

if len(main_files) != 1:
    raise SystemExit(
        "ERROR: Expected exactly one MainActivity. "
        f"Found {len(main_files)}"
    )

main = main_files[0]
main_text = main.read_text()

match = re.search(
    r'^\s*package\s+([\w.]+)',
    main_text,
    re.M
)

if not match:
    raise SystemExit("ERROR: Cannot detect MainActivity package.")

package = match.group(1)
java_dir = main.parent

# -------------------------------------------------
# 3. Register HeyAbcPlugin
# -------------------------------------------------

if main.suffix == ".java":

    if "import com.getcapacitor.BridgeActivity;" not in main_text:
        main_text = main_text.replace(
            match.group(0),
            match.group(0) +
            "\n\nimport com.getcapacitor.BridgeActivity;",
            1
        )

    if "registerPlugin(HeyAbcPlugin.class)" not in main_text:

        if re.search(r'void\s+onCreate\s*\(', main_text):
            if "super.onCreate(savedInstanceState);" not in main_text:
                raise SystemExit(
                    "ERROR: Cannot safely patch Java onCreate."
                )

            main_text = main_text.replace(
                "super.onCreate(savedInstanceState);",
                "registerPlugin(HeyAbcPlugin.class);\n"
                "        super.onCreate(savedInstanceState);",
                1
            )
        else:
            pattern = r'class\s+MainActivity\s+extends\s+BridgeActivity\s*\{'

            if not re.search(pattern, main_text):
                raise SystemExit(
                    "ERROR: Unexpected Java MainActivity."
                )

            main_text = re.sub(
                pattern,
                """class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(HeyAbcPlugin.class);
        super.onCreate(savedInstanceState);
    }
""",
                main_text,
                count=1
            )

else:

    if "registerPlugin(HeyAbcPlugin::class.java)" not in main_text:

        if re.search(r'override\s+fun\s+onCreate\s*\(', main_text):

            if "super.onCreate(savedInstanceState)" not in main_text:
                raise SystemExit(
                    "ERROR: Cannot safely patch Kotlin onCreate."
                )

            main_text = main_text.replace(
                "super.onCreate(savedInstanceState)",
                "registerPlugin(HeyAbcPlugin::class.java)\n"
                "        super.onCreate(savedInstanceState)",
                1
            )

        else:
            pattern = (
                r'class\s+MainActivity\s*:\s*BridgeActivity\s*'
                r'\(\s*\)\s*(?:\{\s*\})?'
            )

            if not re.search(pattern, main_text):
                raise SystemExit(
                    "ERROR: Unexpected Kotlin MainActivity."
                )

            body = """class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: android.os.Bundle?) {
        registerPlugin(HeyAbcPlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}"""

            main_text = re.sub(
                pattern,
                body,
                main_text,
                count=1
            )

main.write_text(main_text)

# -------------------------------------------------
# 4. Android permissions and service declaration
# -------------------------------------------------

ET.register_namespace(
    "android",
    "http://schemas.android.com/apk/res/android"
)

tree = ET.parse(MANIFEST)
xml_root = tree.getroot()
android = "{http://schemas.android.com/apk/res/android}"

permissions = [
    "android.permission.RECORD_AUDIO",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_MICROPHONE",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.WAKE_LOCK",
]

existing = {
    item.get(android + "name")
    for item in xml_root.findall("uses-permission")
}

for permission in permissions:
    if permission not in existing:
        ET.SubElement(
            xml_root,
            "uses-permission",
            {android + "name": permission}
        )

application = xml_root.find("application")

if application is None:
    raise SystemExit("ERROR: application element not found.")

service_name = package + ".HeyAbcWakeWordService"
service = None

for item in application.findall("service"):
    if item.get(android + "name") == service_name:
        service = item
        break

if service is None:
    service = ET.SubElement(application, "service")

service.set(android + "name", service_name)
service.set(android + "enabled", "true")
service.set(android + "exported", "false")
service.set(android + "stopWithTask", "false")
service.set(android + "foregroundServiceType", "microphone")

ET.indent(tree, space="    ")
tree.write(
    MANIFEST,
    encoding="utf-8",
    xml_declaration=True
)

# -------------------------------------------------
# 5. Native wake-word service
# -------------------------------------------------

service_code = r'''package __PACKAGE__

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import androidx.core.content.ContextCompat
import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.KeywordSpotter
import com.k2fsa.sherpa.onnx.KeywordSpotterConfig
import com.k2fsa.sherpa.onnx.OnlineModelConfig
import com.k2fsa.sherpa.onnx.OnlineTransducerModelConfig

class HeyAbcWakeWordService : Service() {

    companion object {
        const val ACTION_WAKE_WORD =
            "__PACKAGE__.ACTION_HEY_ABC_DETECTED"

        private const val TAG = "HeyABC"
        private const val CHANNEL_ID = "abc_wake_word"
        private const val NOTIFICATION_ID = 7301
        private const val SAMPLE_RATE = 16000

        private const val MODEL_DIR =
            "sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01"
    }

    @Volatile
    private var running = false

    private var recorder: AudioRecord? = null
    private var spotter: KeywordSpotter? = null
    private var audioThread: Thread? = null
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int
    ): Int {

        if (running) return START_STICKY

        if (
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.RECORD_AUDIO
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            stopSelf()
            return START_NOT_STICKY
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    createNotification(),
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                )
            } else {
                startForeground(
                    NOTIFICATION_ID,
                    createNotification()
                )
            }

            val power =
                getSystemService(POWER_SERVICE) as PowerManager

            wakeLock = power.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                "ABCSchool:HeyABC"
            ).apply {
                acquire()
            }

            startDetection()

        } catch (e: Exception) {
            Log.e(TAG, "Unable to start Hey ABC", e)
            stopSelf()
            return START_NOT_STICKY
        }

        return START_STICKY
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "ABC voice assistant",
                NotificationManager.IMPORTANCE_LOW
            )

            channel.description = "Hey ABC listening service"

            getSystemService(NotificationManager::class.java)
                .createNotificationChannel(channel)
        }
    }

    private fun createNotification(): Notification {
        val builder =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Notification.Builder(this, CHANNEL_ID)
            } else {
                @Suppress("DEPRECATION")
                Notification.Builder(this)
            }

        return builder
            .setContentTitle("ABC School")
            .setContentText("الاستماع لعبارة Hey ABC مفعّل")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .build()
    }

    private fun startDetection() {

        val config = KeywordSpotterConfig(
            featConfig = FeatureConfig(
                sampleRate = SAMPLE_RATE,
                featureDim = 80
            ),
            modelConfig = OnlineModelConfig(
                transducer = OnlineTransducerModelConfig(
                    encoder = "$MODEL_DIR/encoder-epoch-12-avg-2-chunk-16-left-64.onnx",
                    decoder = "$MODEL_DIR/decoder-epoch-12-avg-2-chunk-16-left-64.onnx",
                    joiner = "$MODEL_DIR/joiner-epoch-12-avg-2-chunk-16-left-64.onnx"
                ),
                tokens = "$MODEL_DIR/tokens.txt",
                numThreads = 2,
                provider = "cpu",
                modelType = "zipformer2"
            ),
            keywordsFile = "$MODEL_DIR/keywords.txt",
            keywordsScore = 2.0f,
            keywordsThreshold = 0.25f
        )

        val kws = KeywordSpotter(
            assetManager = assets,
            config = config
        )

        spotter = kws

        val minBuffer = AudioRecord.getMinBufferSize(
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        )

        if (minBuffer <= 0) {
            throw IllegalStateException("Invalid audio buffer size")
        }

        val audio = AudioRecord(
            MediaRecorder.AudioSource.MIC,
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            minBuffer * 2
        )

        if (audio.state != AudioRecord.STATE_INITIALIZED) {
            audio.release()
            throw IllegalStateException("Microphone initialization failed")
        }

        recorder = audio
        val stream = kws.createStream()

        running = true
        audio.startRecording()

        audioThread = Thread {
            val buffer = ShortArray(1600)

            try {
                while (running) {
                    val count = audio.read(
                        buffer,
                        0,
                        buffer.size
                    )

                    if (count > 0) {
                        val samples = FloatArray(count) {
                            buffer[it] / 32768.0f
                        }

                        stream.acceptWaveform(
                            samples,
                            sampleRate = SAMPLE_RATE
                        )

                        while (running && kws.isReady(stream)) {
                            kws.decode(stream)

                            val keyword =
                                kws.getResult(stream).keyword

                            if (keyword.isNotBlank()) {
                                Log.i(TAG, "Hey ABC detected")
                                kws.reset(stream)

                                sendBroadcast(
                                    Intent(ACTION_WAKE_WORD)
                                        .setPackage(packageName)
                                )
                            }
                        }
                    }
                }
            } catch (e: Exception) {
                if (running) {
                    Log.e(TAG, "Audio processing error", e)
                }
            } finally {
                try {
                    stream.release()
                } catch (_: Exception) {
                }
            }
        }.apply {
            name = "HeyABC-Audio"
            start()
        }
    }

    override fun onDestroy() {
        running = false

        try {
            recorder?.stop()
        } catch (_: Exception) {
        }

        try {
            audioThread?.join(1500)
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
        }

        try {
            recorder?.release()
        } catch (_: Exception) {
        }

        recorder = null

        try {
            spotter?.release()
        } catch (_: Exception) {
        }

        spotter = null

        try {
            if (wakeLock?.isHeld == true) {
                wakeLock?.release()
            }
        } catch (_: Exception) {
        }

        wakeLock = null

        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
}
'''

# -------------------------------------------------
# 6. Capacitor JavaScript bridge plugin
# -------------------------------------------------

plugin_code = r'''package __PACKAGE__

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

@CapacitorPlugin(
    name = "HeyAbc",
    permissions = [
        Permission(
            alias = "microphone",
            strings = [android.Manifest.permission.RECORD_AUDIO]
        )
    ]
)
class HeyAbcPlugin : Plugin() {

    private var receiverRegistered = false

    private val wakeReceiver = object : BroadcastReceiver() {
        override fun onReceive(
            context: Context?,
            intent: Intent?
        ) {
            val data = JSObject()
            data.put("keyword", "HEY ABC")
            notifyListeners("wakeWordDetected", data, true)
        }
    }

    override fun load() {
        super.load()

        if (receiverRegistered) return

        val filter = IntentFilter(
            HeyAbcWakeWordService.ACTION_WAKE_WORD
        )

        if (Build.VERSION.SDK_INT >= 33) {
            getContext().registerReceiver(
                wakeReceiver,
                filter,
                Context.RECEIVER_NOT_EXPORTED
            )
        } else {
            @Suppress("DEPRECATION")
            getContext().registerReceiver(
                wakeReceiver,
                filter
            )
        }

        receiverRegistered = true
    }

    @PluginMethod
    fun start(call: PluginCall) {
        if (
            getPermissionState("microphone") != PermissionState.GRANTED
        ) {
            requestPermissionForAlias(
                "microphone",
                call,
                "microphonePermissionCallback"
            )
            return
        }

        startService(call)
    }

    @PermissionCallback
    private fun microphonePermissionCallback(call: PluginCall) {
        if (
            getPermissionState("microphone") == PermissionState.GRANTED
        ) {
            startService(call)
        } else {
            call.reject("يجب السماح باستخدام الميكروفون.")
        }
    }

    private fun startService(call: PluginCall) {
        try {
            val intent = Intent(
                getContext(),
                HeyAbcWakeWordService::class.java
            )

            androidx.core.content.ContextCompat.startForegroundService(
                getContext(),
                intent
            )

            val result = JSObject()
            result.put("started", true)
            call.resolve(result)

        } catch (e: Exception) {
            call.reject(
                "تعذر تشغيل خدمة Hey ABC: " + e.message
            )
        }
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        val intent = Intent(
            getContext(),
            HeyAbcWakeWordService::class.java
        )

        getContext().stopService(intent)

        val result = JSObject()
        result.put("stopped", true)
        call.resolve(result)
    }

    override fun handleOnDestroy() {
        if (receiverRegistered) {
            try {
                getContext().unregisterReceiver(wakeReceiver)
            } catch (_: Exception) {
            }

            receiverRegistered = false
        }

        super.handleOnDestroy()
    }
}
'''

(java_dir / "HeyAbcWakeWordService.kt").write_text(
    service_code.replace("__PACKAGE__", package)
)

(java_dir / "HeyAbcPlugin.kt").write_text(
    plugin_code.replace("__PACKAGE__", package)
)

print("SUCCESS: Hey ABC native service created.")
print("Kotlin compiler configured.")
print("Android package:", package)
PY

echo "Hey ABC native setup completed."
