#include "jni_bridge.h"
#include <stdlib.h>
#include <string.h>

extern char* GoGenerateKeyPem();
extern int GoOpenSession(char* vin, char* keyPem);
extern void GoFeedBleRx(void* data, int len);
extern char* GoConnectAndHandshake();
extern char* GoEnrollPhoneKey();
extern char* GoExecuteCommand(char* action);
extern char* GoReadTelemetry();
extern void GoCloseSession();

extern char* GoRtcHandleOffer(char* peerId, char* offerSdp, char* localIps, char* stunUrls);
extern int GoRtcSendBinary(char* peerId, void* data, int len);
extern void GoRtcClosePeer(char* peerId);
extern void GoRtcCloseAll();

static JavaVM *g_jvm = NULL;
static jobject g_cb_global = NULL;
static jmethodID g_on_tx_method = NULL;

static jobject g_rtc_cb_global = NULL;
static jmethodID g_rtc_on_open_method = NULL;
static jmethodID g_rtc_on_message_method = NULL;
static jmethodID g_rtc_on_close_method = NULL;

jint JNI_OnLoad(JavaVM *vm, void *reserved) {
    (void)reserved;
    g_jvm = vm;
    return JNI_VERSION_1_6;
}

void mangust_set_jvm(JavaVM *vm) { g_jvm = vm; }

void mangust_set_tx_callback(JNIEnv *env, jobject cb) {
    if (g_cb_global != NULL) {
        (*env)->DeleteGlobalRef(env, g_cb_global);
        g_cb_global = NULL;
    }
    if (cb != NULL) {
        g_cb_global = (*env)->NewGlobalRef(env, cb);
        jclass cls = (*env)->GetObjectClass(env, cb);
        g_on_tx_method = (*env)->GetMethodID(env, cls, "onBleTx", "([B)V");
        (*env)->DeleteLocalRef(env, cls);
    }
}

void mangust_clear_tx_callback(JNIEnv *env) {
    if (g_cb_global != NULL) {
        (*env)->DeleteGlobalRef(env, g_cb_global);
        g_cb_global = NULL;
    }
    g_on_tx_method = NULL;
}

int mangust_send_ble_tx(const uint8_t *data, int len) {
    if (g_jvm == NULL || g_cb_global == NULL || g_on_tx_method == NULL) return -1;
    JNIEnv *env = NULL;
    int attached = 0;
    if ((*g_jvm)->GetEnv(g_jvm, (void **)&env, JNI_VERSION_1_6) != JNI_OK) {
        if ((*g_jvm)->AttachCurrentThread(g_jvm, &env, NULL) != JNI_OK) return -2;
        attached = 1;
    }
    jbyteArray arr = (*env)->NewByteArray(env, len);
    if (arr != NULL) {
        (*env)->SetByteArrayRegion(env, arr, 0, len, (const jbyte *)data);
        (*env)->CallVoidMethod(env, g_cb_global, g_on_tx_method, arr);
        (*env)->DeleteLocalRef(env, arr);
    }
    if (attached) (*g_jvm)->DetachCurrentThread(g_jvm);
    return 0;
}

static jstring cstr_to_jstring(JNIEnv *env, char *s) {
    if (s == NULL) return (*env)->NewStringUTF(env, "");
    jstring out = (*env)->NewStringUTF(env, s);
    free(s);
    return out;
}

JNIEXPORT jstring JNICALL
Java_pro_mangust_tesla_tesla_TeslaBleNative_nativeGenerateKeyPem(JNIEnv *env, jclass clazz) {
    (void)clazz;
    return cstr_to_jstring(env, GoGenerateKeyPem());
}

JNIEXPORT jboolean JNICALL
Java_pro_mangust_tesla_tesla_TeslaBleNative_nativeOpenSession(
    JNIEnv *env, jclass clazz, jstring jVin, jstring jKeyPem, jobject cb
) {
    (void)clazz;
    mangust_set_tx_callback(env, cb);
    const char *vin = (*env)->GetStringUTFChars(env, jVin, NULL);
    const char *pem = (*env)->GetStringUTFChars(env, jKeyPem, NULL);
    int ok = GoOpenSession((char *)vin, (char *)pem);
    (*env)->ReleaseStringUTFChars(env, jVin, vin);
    (*env)->ReleaseStringUTFChars(env, jKeyPem, pem);
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL
Java_pro_mangust_tesla_tesla_TeslaBleNative_nativeFeedBleRx(JNIEnv *env, jclass clazz, jbyteArray jData) {
    (void)clazz;
    if (jData == NULL) return;
    jsize len = (*env)->GetArrayLength(env, jData);
    jbyte *ptr = (*env)->GetByteArrayElements(env, jData, NULL);
    if (ptr != NULL) {
        GoFeedBleRx((void *)ptr, (int)len);
        (*env)->ReleaseByteArrayElements(env, jData, ptr, JNI_ABORT);
    }
}

JNIEXPORT jstring JNICALL
Java_pro_mangust_tesla_tesla_TeslaBleNative_nativeConnectAndHandshake(JNIEnv *env, jclass clazz) {
    (void)clazz;
    return cstr_to_jstring(env, GoConnectAndHandshake());
}

JNIEXPORT jstring JNICALL
Java_pro_mangust_tesla_tesla_TeslaBleNative_nativeEnrollPhoneKey(JNIEnv *env, jclass clazz) {
    (void)clazz;
    return cstr_to_jstring(env, GoEnrollPhoneKey());
}

JNIEXPORT jstring JNICALL
Java_pro_mangust_tesla_tesla_TeslaBleNative_nativeExecuteCommand(JNIEnv *env, jclass clazz, jstring jAction) {
    (void)clazz;
    const char *act = (*env)->GetStringUTFChars(env, jAction, NULL);
    char *res = GoExecuteCommand((char *)act);
    (*env)->ReleaseStringUTFChars(env, jAction, act);
    return cstr_to_jstring(env, res);
}

JNIEXPORT jstring JNICALL
Java_pro_mangust_tesla_tesla_TeslaBleNative_nativeReadTelemetry(JNIEnv *env, jclass clazz) {
    (void)clazz;
    return cstr_to_jstring(env, GoReadTelemetry());
}

JNIEXPORT void JNICALL
Java_pro_mangust_tesla_tesla_TeslaBleNative_nativeCloseSession(JNIEnv *env, jclass clazz) {
    (void)clazz;
    GoCloseSession();
    mangust_clear_tx_callback(env);
}

void mangust_set_rtc_callback(JNIEnv *env, jobject cb) {
    if (g_rtc_cb_global != NULL) {
        (*env)->DeleteGlobalRef(env, g_rtc_cb_global);
        g_rtc_cb_global = NULL;
    }
    g_rtc_on_open_method = NULL;
    g_rtc_on_message_method = NULL;
    g_rtc_on_close_method = NULL;

    if (cb != NULL) {
        g_rtc_cb_global = (*env)->NewGlobalRef(env, cb);
        jclass cls = (*env)->GetObjectClass(env, cb);
        g_rtc_on_open_method = (*env)->GetMethodID(env, cls, "onRtcOpen", "(Ljava/lang/String;)V");
        g_rtc_on_message_method = (*env)->GetMethodID(env, cls, "onRtcMessage", "(Ljava/lang/String;[B)V");
        g_rtc_on_close_method = (*env)->GetMethodID(env, cls, "onRtcClose", "(Ljava/lang/String;)V");
        (*env)->DeleteLocalRef(env, cls);
    }
}

static JNIEnv* attach_jni_env(int *attached) {
    *attached = 0;
    if (g_jvm == NULL) return NULL;
    JNIEnv *env = NULL;
    if ((*g_jvm)->GetEnv(g_jvm, (void **)&env, JNI_VERSION_1_6) != JNI_OK) {
        if ((*g_jvm)->AttachCurrentThread(g_jvm, &env, NULL) != JNI_OK) return NULL;
        *attached = 1;
    }
    return env;
}

void mangust_rtc_on_open(const char *peerId) {
    if (g_rtc_cb_global == NULL || g_rtc_on_open_method == NULL || peerId == NULL) return;
    int attached = 0;
    JNIEnv *env = attach_jni_env(&attached);
    if (env == NULL) return;
    jstring jPeer = (*env)->NewStringUTF(env, peerId);
    if (jPeer != NULL) {
        (*env)->CallVoidMethod(env, g_rtc_cb_global, g_rtc_on_open_method, jPeer);
        (*env)->DeleteLocalRef(env, jPeer);
    }
    if (attached) (*g_jvm)->DetachCurrentThread(g_jvm);
}

void mangust_rtc_on_message(const char *peerId, const uint8_t *data, int len) {
    if (g_rtc_cb_global == NULL || g_rtc_on_message_method == NULL || peerId == NULL || data == NULL || len <= 0) return;
    int attached = 0;
    JNIEnv *env = attach_jni_env(&attached);
    if (env == NULL) return;
    jstring jPeer = (*env)->NewStringUTF(env, peerId);
    jbyteArray jArr = (*env)->NewByteArray(env, len);
    if (jPeer != NULL && jArr != NULL) {
        (*env)->SetByteArrayRegion(env, jArr, 0, len, (const jbyte *)data);
        (*env)->CallVoidMethod(env, g_rtc_cb_global, g_rtc_on_message_method, jPeer, jArr);
    }
    if (jArr != NULL) (*env)->DeleteLocalRef(env, jArr);
    if (jPeer != NULL) (*env)->DeleteLocalRef(env, jPeer);
    if (attached) (*g_jvm)->DetachCurrentThread(g_jvm);
}

void mangust_rtc_on_close(const char *peerId) {
    if (g_rtc_cb_global == NULL || g_rtc_on_close_method == NULL || peerId == NULL) return;
    int attached = 0;
    JNIEnv *env = attach_jni_env(&attached);
    if (env == NULL) return;
    jstring jPeer = (*env)->NewStringUTF(env, peerId);
    if (jPeer != NULL) {
        (*env)->CallVoidMethod(env, g_rtc_cb_global, g_rtc_on_close_method, jPeer);
        (*env)->DeleteLocalRef(env, jPeer);
    }
    if (attached) (*g_jvm)->DetachCurrentThread(g_jvm);
}

JNIEXPORT void JNICALL
Java_pro_mangust_tesla_stream_NativeRtcBridge_nativeInit(JNIEnv *env, jclass clazz, jobject cb) {
    (void)clazz;
    mangust_set_rtc_callback(env, cb);
}

JNIEXPORT jstring JNICALL
Java_pro_mangust_tesla_stream_NativeRtcBridge_nativeHandleOffer(
    JNIEnv *env, jclass clazz, jstring jPeerId, jstring jOfferSdp, jstring jLocalIps, jstring jStunUrls
) {
    (void)clazz;
    const char *peerId = (*env)->GetStringUTFChars(env, jPeerId, NULL);
    const char *offerSdp = (*env)->GetStringUTFChars(env, jOfferSdp, NULL);
    const char *localIps = (*env)->GetStringUTFChars(env, jLocalIps, NULL);
    const char *stunUrls = (*env)->GetStringUTFChars(env, jStunUrls, NULL);
    char *res = GoRtcHandleOffer((char *)peerId, (char *)offerSdp, (char *)localIps, (char *)stunUrls);
    (*env)->ReleaseStringUTFChars(env, jPeerId, peerId);
    (*env)->ReleaseStringUTFChars(env, jOfferSdp, offerSdp);
    (*env)->ReleaseStringUTFChars(env, jLocalIps, localIps);
    (*env)->ReleaseStringUTFChars(env, jStunUrls, stunUrls);
    return cstr_to_jstring(env, res);
}

JNIEXPORT jboolean JNICALL
Java_pro_mangust_tesla_stream_NativeRtcBridge_nativeSendBinary(
    JNIEnv *env, jclass clazz, jstring jPeerId, jbyteArray jData
) {
    (void)clazz;
    if (jPeerId == NULL || jData == NULL) return JNI_FALSE;
    const char *peerId = (*env)->GetStringUTFChars(env, jPeerId, NULL);
    jsize len = (*env)->GetArrayLength(env, jData);
    jbyte *ptr = (*env)->GetByteArrayElements(env, jData, NULL);
    int ok = 0;
    if (ptr != NULL) {
        ok = GoRtcSendBinary((char *)peerId, (void *)ptr, (int)len);
        (*env)->ReleaseByteArrayElements(env, jData, ptr, JNI_ABORT);
    }
    (*env)->ReleaseStringUTFChars(env, jPeerId, peerId);
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL
Java_pro_mangust_tesla_stream_NativeRtcBridge_nativeClosePeer(JNIEnv *env, jclass clazz, jstring jPeerId) {
    (void)clazz;
    if (jPeerId == NULL) return;
    const char *peerId = (*env)->GetStringUTFChars(env, jPeerId, NULL);
    GoRtcClosePeer((char *)peerId);
    (*env)->ReleaseStringUTFChars(env, jPeerId, peerId);
}

JNIEXPORT void JNICALL
Java_pro_mangust_tesla_stream_NativeRtcBridge_nativeCloseAll(JNIEnv *env, jclass clazz) {
    (void)env;
    (void)clazz;
    GoRtcCloseAll();
}
