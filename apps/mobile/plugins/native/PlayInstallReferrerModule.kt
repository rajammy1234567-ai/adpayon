package com.adpayon.app

import com.android.installreferrer.api.InstallReferrerClient
import com.android.installreferrer.api.InstallReferrerStateListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Official Google Play Install Referrer Client wrapper.
 * Safely handles connection lifecycle, transient errors, and always closes the service connection.
 * Returns structured status so JS only marks retrieval complete on terminal outcomes
 * (OK or FEATURE_NOT_SUPPORTED), allowing retries after transient failures.
 */
class PlayInstallReferrerModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "PlayInstallReferrer"

    @ReactMethod
    fun getInstallReferrer(promise: Promise) {
        val settled = AtomicBoolean(false)
        val referrerClient: InstallReferrerClient

        try {
            referrerClient = InstallReferrerClient.newBuilder(reactApplicationContext).build()
        } catch (t: Throwable) {
            val map = Arguments.createMap().apply {
                putString("status", "ERROR")
                putNull("referrerUrl")
                putString("error", t.message ?: "Failed to build InstallReferrerClient")
            }
            promise.resolve(map)
            return
        }

        fun finish(status: String, referrerUrl: String? = null, clickTs: Long = 0L, installTs: Long = 0L, instant: Boolean = false, errMsg: String? = null) {
            if (settled.compareAndSet(false, true)) {
                try {
                    referrerClient.endConnection()
                } catch (_: Throwable) {
                    // Always swallow cleanup errors
                }
                val result = Arguments.createMap().apply {
                    putString("status", status)
                    if (referrerUrl != null) putString("referrerUrl", referrerUrl) else putNull("referrerUrl")
                    putDouble("clickTimestampSeconds", clickTs.toDouble())
                    putDouble("installBeginTimestampSeconds", installTs.toDouble())
                    putBoolean("googlePlayInstant", instant)
                    if (errMsg != null) putString("error", errMsg)
                }
                promise.resolve(result)
            }
        }

        try {
            referrerClient.startConnection(object : InstallReferrerStateListener {
                override fun onInstallReferrerSetupFinished(responseCode: Int) {
                    when (responseCode) {
                        InstallReferrerClient.InstallReferrerResponse.OK -> {
                            try {
                                val response = referrerClient.installReferrer
                                finish(
                                    status = "OK",
                                    referrerUrl = response.installReferrer,
                                    clickTs = response.referrerClickTimestampSeconds,
                                    installTs = response.installBeginTimestampSeconds,
                                    instant = response.googlePlayInstantParam
                                )
                            } catch (t: Throwable) {
                                finish(status = "ERROR", errMsg = t.message ?: "Failed reading referrer details")
                            }
                        }
                        InstallReferrerClient.InstallReferrerResponse.FEATURE_NOT_SUPPORTED -> {
                            finish(status = "FEATURE_NOT_SUPPORTED")
                        }
                        InstallReferrerClient.InstallReferrerResponse.SERVICE_UNAVAILABLE -> {
                            finish(status = "SERVICE_UNAVAILABLE")
                        }
                        InstallReferrerClient.InstallReferrerResponse.DEVELOPER_ERROR -> {
                            finish(status = "DEVELOPER_ERROR")
                        }
                        else -> {
                            finish(status = "ERROR", errMsg = "Unexpected response code: $responseCode")
                        }
                    }
                }

                override fun onInstallReferrerServiceDisconnected() {
                    finish(status = "DISCONNECTED")
                }
            })
        } catch (t: Throwable) {
            finish(status = "ERROR", errMsg = t.message ?: "Failed starting referrer connection")
        }
    }
}
