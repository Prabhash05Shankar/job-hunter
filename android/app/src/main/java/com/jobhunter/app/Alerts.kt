package com.jobhunter.app

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/** Asks the PC for news. Every 15 minutes normally, about every minute while a session is running. */
class AlertWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val pc = Pc(applicationContext)
        if (pc.token == null) return Result.success()
        val news = try { pc.alerts() } catch (_: Exception) { return Result.success() } // PC off or unreachable: the next check tries again
        val first = pc.since == 0L
        val questions = news.getJSONArray("questions")
        val open = (0 until questions.length()).map { questions.getJSONObject(it) }
        if (!MainActivity.visible) {
            for (q in open) if (q.getString("id") !in pc.asked) show(QUESTIONS, 1_000_000 + q.getInt("id"), "Claude needs an answer", q.getString("question"), q.getInt("session_id"))
            val done = news.getJSONArray("sessions")
            if (!first) for (i in 0 until done.length()) done.getJSONObject(i).let { show(SESSIONS, it.getInt("id"), "${it.getString("title")}: ${it.getString("label")}", it.getString("step"), it.getInt("id")) }
        }
        pc.asked = open.map { it.getString("id") }.toSet()
        pc.since = news.getLong("now")
        if (news.getInt("active") > 0) watch(applicationContext, 1)
        return Result.success()
    }

    private fun show(channel: String, id: Int, title: String, text: String, session: Int) {
        val c = applicationContext
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val open = PendingIntent.getActivity(c, id, Intent(c, MainActivity::class.java).putExtra("session", session), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        c.getSystemService(NotificationManager::class.java).notify(id, NotificationCompat.Builder(c, channel)
            .setSmallIcon(R.drawable.ic_case).setColor(c.getColor(R.color.brand)).setContentTitle(title).setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text)).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(open).setAutoCancel(true).build())
    }

    companion object {
        const val QUESTIONS = "questions"
        const val SESSIONS = "sessions"
        private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        fun start(c: Context) {
            c.getSystemService(NotificationManager::class.java).createNotificationChannels(listOf(
                NotificationChannel(QUESTIONS, c.getString(R.string.channel_questions), NotificationManager.IMPORTANCE_HIGH).apply { lockscreenVisibility = Notification.VISIBILITY_PRIVATE },
                NotificationChannel(SESSIONS, c.getString(R.string.channel_sessions), NotificationManager.IMPORTANCE_DEFAULT).apply { lockscreenVisibility = Notification.VISIBILITY_PRIVATE }))
            WorkManager.getInstance(c).enqueueUniquePeriodicWork("alerts", ExistingPeriodicWorkPolicy.KEEP,
                PeriodicWorkRequestBuilder<AlertWorker>(15, TimeUnit.MINUTES).setConstraints(online).build())
        }
        fun watch(c: Context, minutes: Long) {
            WorkManager.getInstance(c).enqueueUniqueWork("watch", ExistingWorkPolicy.APPEND_OR_REPLACE,
                OneTimeWorkRequestBuilder<AlertWorker>().setInitialDelay(minutes, TimeUnit.MINUTES).setConstraints(online).build())
        }
        fun watchFromApp(c: Context) {
            WorkManager.getInstance(c).enqueueUniqueWork("watch", ExistingWorkPolicy.REPLACE,
                OneTimeWorkRequestBuilder<AlertWorker>().setInitialDelay(5, TimeUnit.SECONDS).setConstraints(online).build())
        }
    }
}
