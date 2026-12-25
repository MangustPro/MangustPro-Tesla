package main

/*
#include "jni_bridge.h"
#include <stdlib.h>
*/
import "C"

import (
	"context"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"encoding/binary"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"sync"
	"time"
	"unsafe"

	"github.com/teslamotors/vehicle-command/pkg/connector"
	"github.com/teslamotors/vehicle-command/pkg/protocol"
	"github.com/teslamotors/vehicle-command/pkg/protocol/protobuf/vcsec"
	"github.com/teslamotors/vehicle-command/pkg/vehicle"
)

// bleBridgeConnector implements Tesla's connector.Connector over Android BLE GATT callbacks.
type bleBridgeConnector struct {
	vin    string
	rxChan chan []byte
	rxBuf  []byte
	mu     sync.Mutex
	closed bool
}

func newBleBridgeConnector(vin string) *bleBridgeConnector {
	return &bleBridgeConnector{
		vin:    vin,
		rxChan: make(chan []byte, 32),
	}
}

func (c *bleBridgeConnector) Receive() <-chan []byte { return c.rxChan }
func (c *bleBridgeConnector) VIN() string            { return c.vin }
func (c *bleBridgeConnector) PreferredAuthMethod() connector.AuthMethod {
	return connector.AuthMethodGCM
}
func (c *bleBridgeConnector) RetryInterval() time.Duration  { return 1 * time.Second }
func (c *bleBridgeConnector) AllowedLatency() time.Duration { return 4 * time.Second }

func (c *bleBridgeConnector) Send(ctx context.Context, buffer []byte) error {
	c.mu.Lock()
	closed := c.closed
	c.mu.Unlock()
	if closed {
		return errors.New("ble bridge closed")
	}
	if len(buffer) > 65533 {
		return errors.New("ble frame too large")
	}
	// Tesla BLE GATT uses 2-byte big-endian length prefix before protobuf RoutableMessage
	framed := make([]byte, 2+len(buffer))
	binary.BigEndian.PutUint16(framed[0:2], uint16(len(buffer)))
	copy(framed[2:], buffer)
	rc := C.mangust_send_ble_tx((*C.uint8_t)(unsafe.Pointer(&framed[0])), C.int(len(framed)))
	if rc != 0 {
		return fmt.Errorf("ble tx callback error: %d", int(rc))
	}
	return nil
}

func (c *bleBridgeConnector) FeedRx(chunk []byte) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return
	}
	c.rxBuf = append(c.rxBuf, chunk...)
	for len(c.rxBuf) >= 2 {
		msgLen := int(binary.BigEndian.Uint16(c.rxBuf[0:2]))
		if msgLen == 0 || msgLen > 32768 {
			c.rxBuf = nil
			return
		}
		if len(c.rxBuf) < 2+msgLen {
			return
		}
		frame := make([]byte, msgLen)
		copy(frame, c.rxBuf[2:2+msgLen])
		c.rxBuf = c.rxBuf[2+msgLen:]
		select {
		case c.rxChan <- frame:
		default:
		}
	}
}

func (c *bleBridgeConnector) Close() {
	c.mu.Lock()
	if !c.closed {
		c.closed = true
		close(c.rxChan)
	}
	c.mu.Unlock()
}

var (
	sessionMu  sync.Mutex
	activeConn *bleBridgeConnector
	activeVeh  *vehicle.Vehicle
	activeKey  protocol.ECDHPrivateKey
	activePub  *ecdh.PublicKey
)

//export GoGenerateKeyPem
func GoGenerateKeyPem() *C.char {
	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return C.CString("")
	}
	der, err := x509.MarshalECPrivateKey(priv)
	if err != nil {
		return C.CString("")
	}
	block := &pem.Block{Type: "EC PRIVATE KEY", Bytes: der}
	return C.CString(string(pem.EncodeToMemory(block)))
}

//export GoOpenSession
func GoOpenSession(cVin *C.char, cKeyPem *C.char) C.int {
	vin := C.GoString(cVin)
	keyPem := C.GoString(cKeyPem)

	block, _ := pem.Decode([]byte(keyPem))
	if block == nil {
		return 0
	}
	ecKey, err := x509.ParseECPrivateKey(block.Bytes)
	if err != nil {
		return 0
	}
	ecdhKey, err := ecKey.ECDH()
	if err != nil {
		return 0
	}
	skey := protocol.UnmarshalECDHPrivateKey(ecdhKey.Bytes())
	if skey == nil {
		return 0
	}

	sessionMu.Lock()
	defer sessionMu.Unlock()
	if activeVeh != nil {
		activeVeh.Disconnect()
		activeVeh = nil
	}
	if activeConn != nil {
		activeConn.Close()
		activeConn = nil
	}

	conn := newBleBridgeConnector(vin)
	veh, err := vehicle.NewVehicle(conn, skey, nil)
	if err != nil {
		conn.Close()
		return 0
	}
	activeConn = conn
	activeVeh = veh
	activeKey = skey
	activePub = ecdhKey.PublicKey()
	return 1
}

//export GoFeedBleRx
func GoFeedBleRx(data unsafe.Pointer, length C.int) {
	if length <= 0 || data == nil {
		return
	}
	slice := C.GoBytes(data, length)
	sessionMu.Lock()
	conn := activeConn
	sessionMu.Unlock()
	if conn != nil {
		conn.FeedRx(slice)
	}
}

//export GoConnectAndHandshake
func GoConnectAndHandshake() *C.char {
	sessionMu.Lock()
	veh := activeVeh
	sessionMu.Unlock()
	if veh == nil {
		return C.CString("BLE сесія не ініціалізована")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	if err := veh.Connect(ctx); err != nil {
		return C.CString("Помилка Connect: " + err.Error())
	}
	if err := veh.StartSession(ctx, nil); err != nil {
		return C.CString("Помилка StartSession (перевірте, чи додано ключ через NFC-картку): " + err.Error())
	}
	return C.CString("")
}

//export GoEnrollPhoneKey
func GoEnrollPhoneKey() *C.char {
	sessionMu.Lock()
	veh := activeVeh
	pub := activePub
	sessionMu.Unlock()
	if veh == nil || pub == nil {
		return C.CString("Спочатку підключіться до Tesla по BLE")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	_ = veh.Connect(ctx)
	if err := veh.SendAddKeyRequest(ctx, pub, true, vcsec.KeyFormFactor_KEY_FORM_FACTOR_ANDROID_DEVICE); err != nil {
		return C.CString("Помилка запиту ключа: " + err.Error())
	}
	return C.CString("OK: Прикладіть NFC-картку Tesla до центральної консолі та підтвердіть на екрані авто!")
}

//export GoExecuteCommand
func GoExecuteCommand(cAction *C.char) *C.char {
	action := C.GoString(cAction)
	sessionMu.Lock()
	veh := activeVeh
	sessionMu.Unlock()

	type result struct {
		OK      bool   `json:"ok"`
		Message string `json:"message"`
	}
	marshal := func(ok bool, msg string) *C.char {
		b, _ := json.Marshal(result{OK: ok, Message: msg})
		return C.CString(string(b))
	}

	if veh == nil {
		return marshal(false, "Tesla BLE не підключено")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var err error
	switch action {
	case "lock":
		err = veh.Lock(ctx)
	case "unlock":
		err = veh.Unlock(ctx)
	case "frunk":
		err = veh.OpenFrunk(ctx)
	case "trunk":
		err = veh.ActuateTrunk(ctx)
	case "charge_port":
		err = veh.OpenChargePort(ctx)
	case "close_charge_port":
		err = veh.CloseChargePort(ctx)
	case "climate_on", "climate_toggle":
		err = veh.ClimateOn(ctx)
	case "climate_off":
		err = veh.ClimateOff(ctx)
	case "windows_vent":
		err = veh.VentWindows(ctx)
	case "windows_close":
		err = veh.CloseWindows(ctx)
	case "flash_lights":
		err = veh.FlashLights(ctx)
	case "honk":
		err = veh.HonkHorn(ctx)
	case "charge_start":
		err = veh.ChargeStart(ctx)
	case "charge_stop":
		err = veh.ChargeStop(ctx)
	case "wake":
		err = veh.Wakeup(ctx)
	default:
		return marshal(false, "Невідома BLE команда: "+action)
	}
	if err != nil {
		return marshal(false, "BLE помилка: "+err.Error())
	}
	return marshal(true, "Tesla BLE: "+action+" виконано")
}

//export GoReadTelemetry
func GoReadTelemetry() *C.char {
	sessionMu.Lock()
	veh := activeVeh
	sessionMu.Unlock()
	if veh == nil {
		return C.CString("{}")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()

	out := map[string]any{"bleConnected": true}
	if body, err := veh.BodyControllerState(ctx); err == nil && body != nil {
		out["locked"] = body.VehicleLockState == vcsec.VehicleLockState_E_VEHICLELOCKSTATE_LOCKED
	}
	if data, err := veh.GetState(ctx, vehicle.StateCategoryCharge); err == nil && data != nil {
		if cs := data.GetChargeState(); cs != nil {
			out["batteryLevel"] = cs.GetBatteryLevel()
			out["rangeKm"] = float64(cs.GetBatteryRange()) * 1.60934
			out["voltage"] = cs.GetChargerVoltage()
			out["powerKw"] = cs.GetChargerPower()
		}
	}
	b, _ := json.Marshal(out)
	return C.CString(string(b))
}

//export GoCloseSession
func GoCloseSession() {
	sessionMu.Lock()
	defer sessionMu.Unlock()
	if activeVeh != nil {
		activeVeh.Disconnect()
		activeVeh = nil
	}
	if activeConn != nil {
		activeConn.Close()
		activeConn = nil
	}
}

func main() {}
