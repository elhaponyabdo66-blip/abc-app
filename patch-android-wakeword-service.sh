
#!/usr/bin/env bash
set -euo pipefail

echo "Preparing Hey ABC Android foreground service..."

MANIFEST="android/app/src/main/AndroidManifest.xml"
JAVA_DIR="android/app/src/main/java/ly/abc/school"
SERVICE="$JAVA_DIR/HeyAbcWakeWordService.kt"

if [ ! -f "$MANIFEST" ]; then
  echo "ERROR: AndroidManifest.xml not found."
  exit 1
fi

mkdir -p "$JAVA_DIR"

python3 <<'PY'
from pathlib import Path
import xml.etree.ElementTree as ET

path = Path("android/app/src/main/AndroidManifest.xml")
tree = ET.parse(path)
root = tree.getroot()

android = "{http://schemas.android.com/apk/res/android}"

permissions = [
    "android.permission.RECORD_AUDIO",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_MICROPHONE",
    "android.permission.POST_NOTIFICATIONS",
]

existing = {
    item.get(android + "name")
    for item in root.findall("uses-permission")
}

for permission in permissions:
    if permission not in existing:
        ET.SubElement(
            root,
            "uses-permission",
            {android + "name": permission}
        )

application = root.find("application")
if application is None:
    raise SystemExit("ERROR: application element not found.")

service_name = ".HeyAbcWakeWordService"

found = False
for item in application.findall("service"):
    if item.get(android + "name") == service_name:
        found = True
        item.set(android + "exported", "false")
        item.set(android + "foregroundServiceType", "microphone")

if not found:
    ET.SubElement(
        application,
        "service",
        {
            android + "name": service_name,
            android + "enabled": "true",
            android + "exported": "false",
            android + "foregroundServiceType": "microphone",
        }
    )

ET.indent(tree, space="    ")
tree.write(path, encoding="utf-8", xml_declaration=True)

print("SUCCESS: Android microphone permissions and service registered.")
PY

cat > "$SERVICE" <<'KOTLIN'
package ly.abc.school

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.IBinder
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
            "ly.abc.school.ACTION_HEY_ABC_DETECTED"

        private const val TAG = "HeyABC"
        private const val CHANNEL_ID = "abc_wake_word"
        private const val NOTIFICATION_ID = 7301
        private const val SAMPLE_RATE = 16000
    }

    @Volatile
    private var running = false

    private var audioRecord: AudioRecord? = null
    private var spotter: KeywordSpotter? = null
    private var audioThread: Thread? = null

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

        if (ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.RECORD_AUDIO
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            Log.e(TAG, "Microphone permission not granted.")
            stopSelf()
            return START_NOT_STICKY
        }

        startForeground(
            NOTIFICATION_ID,
            createNotification()
        )

        try {
            startWakeWordDetection()
        } catch (e: Exception) {
            Log.e(TAG, "Could not start wake word detection", e)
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
            .setContentText("خدمة الاستماع لعبارة Hey ABC تعمل")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .build()
    }

    private fun startWakeWordDetection() {
        val model = "wakeword"

        val config = KeywordSpotterConfig(
            featConfig = FeatureConfig(
                sampleRate = SAMPLE_RATE,
                featureDim = 80
            ),
            modelConfig = OnlineModelConfig(
                transducer = OnlineTransducerModelConfig(
                    encoder = "$model/encoder.onnx",
                    decoder = "$model/decoder.onnx",
                    joiner = "$model/joiner.onnx"
                ),
                tokens = "$model/tokens.txt",
                numThreads = 2,
                provider = "cpu",
                modelType = "zipformer2",
                modelingUnit = "bpe",
                bpeVocab = "$model/bpe.model"
            ),
            keywordsFile = "$model/keywords.txt",
            keywordsScore = 2.0f,
            keywordsThreshold = 0.25f
        )

        spotter = KeywordSpotter(
            assetManager = assets,
            config = config
        )

        val minBuffer = AudioRecord.getMinBufferSize(
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        )

        if (minBuffer <= 0) {
            throw IllegalStateException("Invalid microphone buffer size")
        }

        val recorder = AudioRecord(
            MediaRecorder.AudioSource.MIC,
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            minBuffer * 2
        )

        if (recorder.state != AudioRecord.STATE_INITIALIZED) {
            recorder.release()
            throw IllegalStateException("Microphone initialization failed")
        }

        audioRecord = recorder
        val stream = spotter!!.createStream()

        running = true
        recorder.startRecording()

        audioThread = Thread {
            val buffer = ShortArray(1600)

            try {
                while (running) {
                    val count = recorder.read(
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

                        while (running && spotter!!.isReady(stream)) {
                            spotter!!.decode(stream)

                            val result =
                                spotter!!.getResult(stream).keyword

                            if (result.isNotBlank()) {
                                Log.i(TAG, "Wake word detected")

                                spotter!!.reset(stream)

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
                    Log.e(TAG, "Audio processing failed", e)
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
            audioRecord?.stop()
        } catch (_: Exception) {
        }

        try {
            audioThread?.join(1000)
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
        }

        try {
            audioRecord?.release()
        } catch (_: Exception) {
        }

        audioRecord = null

        try {
            spotter?.release()
        } catch (_: Exception) {
        }

        spotter = null

        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
}
KOTLIN

echo "SUCCESS: Hey ABC foreground service files created."
