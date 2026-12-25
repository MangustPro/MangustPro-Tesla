#ifndef MANGUST_JNI_BRIDGE_H
#define MANGUST_JNI_BRIDGE_H

#include <jni.h>
#include <stdint.h>

void mangust_set_jvm(JavaVM *vm);
void mangust_set_tx_callback(JNIEnv *env, jobject cb);
void mangust_clear_tx_callback(JNIEnv *env);
int mangust_send_ble_tx(const uint8_t *data, int len);

#endif
