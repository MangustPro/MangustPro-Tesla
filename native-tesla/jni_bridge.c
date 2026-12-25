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

static JavaVM *g_jvm = NULL;
static jobject g_cb_global = NULL;
static jmethodID g_on_tx_method = NULL;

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
