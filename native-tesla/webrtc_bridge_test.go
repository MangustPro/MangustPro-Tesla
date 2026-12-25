package main

import (
	"bytes"
	"sync"
	"testing"
	"time"

	"github.com/pion/webrtc/v4"
)

func TestRtcLoopbackOfferAnswerAndChunkedDataChannel(t *testing.T) {
	origOpen := rtcOnOpenHook
	origMsg := rtcOnMessageHook
	origClose := rtcOnCloseHook
	defer func() {
		rtcOnOpenHook = origOpen
		rtcOnMessageHook = origMsg
		rtcOnCloseHook = origClose
		rtcCloseAll()
	}()

	opened := make(chan string, 1)
	receivedOnAnswerer := make(chan []byte, 4)

	rtcOnOpenHook = func(peerId string) {
		opened <- peerId
	}
	rtcOnMessageHook = func(peerId string, data []byte) {
		cp := make([]byte, len(data))
		copy(cp, data)
		receivedOnAnswerer <- cp
	}
	rtcOnCloseHook = func(peerId string) {}

	se := webrtc.SettingEngine{}
	se.SetNetworkTypes([]webrtc.NetworkType{webrtc.NetworkTypeUDP4})
	se.SetIncludeLoopbackCandidate(true)
	offerApi := webrtc.NewAPI(webrtc.WithSettingEngine(se))

	pcOffer, err := offerApi.NewPeerConnection(webrtc.Configuration{})
	if err != nil {
		t.Fatalf("NewPeerConnection failed: %v", err)
	}
	defer pcOffer.Close()

	dcOffer, err := pcOffer.CreateDataChannel("mangust-stream", nil)
	if err != nil {
		t.Fatalf("CreateDataChannel failed: %v", err)
	}

	offererAcc := newChunkAssembler()
	receivedOnOfferer := make(chan []byte, 4)
	var offererNextId uint16 = 1

	dcOpenCh := make(chan struct{})
	dcOffer.OnOpen(func() {
		close(dcOpenCh)
	})
	dcOffer.OnMessage(func(msg webrtc.DataChannelMessage) {
		if full, ok := offererAcc.feed(msg.Data); ok {
			receivedOnOfferer <- full
		}
	})

	offer, err := pcOffer.CreateOffer(nil)
	if err != nil {
		t.Fatalf("CreateOffer failed: %v", err)
	}
	gatherDone := webrtc.GatheringCompletePromise(pcOffer)
	if err := pcOffer.SetLocalDescription(offer); err != nil {
		t.Fatalf("SetLocalDescription failed: %v", err)
	}
	select {
	case <-gatherDone:
	case <-time.After(2 * time.Second):
	}

	answerSdp, cands, err := rtcHandleOffer("peer-test-1", pcOffer.LocalDescription().SDP, "127.0.0.1", "")
	if err != nil {
		t.Fatalf("rtcHandleOffer failed: %v", err)
	}
	if cands < 1 {
		t.Fatalf("expected >=1 ICE candidate, got %d", cands)
	}

	if err := pcOffer.SetRemoteDescription(webrtc.SessionDescription{
		Type: webrtc.SDPTypeAnswer,
		SDP:  answerSdp,
	}); err != nil {
		t.Fatalf("SetRemoteDescription failed: %v", err)
	}

	select {
	case <-dcOpenCh:
	case <-time.After(6 * time.Second):
		t.Fatal("Offerer DataChannel did not open within timeout")
	}
	select {
	case pid := <-opened:
		if pid != "peer-test-1" {
			t.Fatalf("unexpected peerId opened: %s", pid)
		}
	case <-time.After(4 * time.Second):
		t.Fatal("Answerer OnOpen hook did not fire")
	}

	// 1. Test small 50-byte control packet Offerer -> Answerer
	small := make([]byte, 50)
	small[0] = 0x7F
	for i := 1; i < len(small); i++ {
		small[i] = byte(i)
	}
	for _, f := range frameRtcPackets(small, &offererNextId) {
		if err := dcOffer.Send(f); err != nil {
			t.Fatalf("dcOffer.Send small failed: %v", err)
		}
	}
	select {
	case got := <-receivedOnAnswerer:
		if !bytes.Equal(got, small) {
			t.Fatalf("small payload mismatch: got %d bytes, want %d", len(got), len(small))
		}
	case <-time.After(4 * time.Second):
		t.Fatal("Answerer did not receive small packet")
	}

	// 2. Test 180 KB chunked payload Answerer -> Offerer (simulating apps list + WebP icons)
	large := make([]byte, 180*1024)
	large[0] = 0x0F
	for i := 1; i < len(large); i++ {
		large[i] = byte((i * 31) ^ 0xA5)
	}
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		if !rtcSendBinary("peer-test-1", large) {
			t.Errorf("rtcSendBinary returned false")
		}
	}()
	wg.Wait()

	select {
	case got := <-receivedOnOfferer:
		if !bytes.Equal(got, large) {
			t.Fatalf("180 KB payload mismatch: got %d bytes, want %d", len(got), len(large))
		}
	case <-time.After(6 * time.Second):
		t.Fatal("Offerer did not receive 180 KB chunked payload")
	}
}
