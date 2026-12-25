#ifndef MANGUST_JNI_BRIDGE_H
#define MANGUST_JNI_BRIDGE_H

#include <jni.h>
#include <stdint.h>

void mangust_set_jvm(JavaVM *vm);
void mangust_set_tx_callback(JNIEnv *env, jobject cb);
void mangust_clear_tx_callback(JNIEnv *env);
int mangust_send_ble_tx(const uint8_t *data, int len);

void mangust_set_rtc_callback(JNIEnv *env, jobject cb);
void mangust_rtc_on_open(const char *peerId);
void mangust_rtc_on_message(const char *peerId, const uint8_t *data, int len);
void mangust_rtc_on_close(const char *peerId);

#endif
