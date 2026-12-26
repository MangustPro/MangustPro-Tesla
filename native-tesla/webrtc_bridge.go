package main

/*
#include "jni_bridge.h"
#include <stdlib.h>
*/
import "C"

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"strings"
	"sync"
	"time"
	"unsafe"

	"github.com/pion/transport/v5"
	"github.com/pion/webrtc/v4"
)

const (
	rtcPacketSingle   byte = 0xFE
	rtcPacketChunked  byte = 0xFF
	rtcMaxChunkBytes       = 16000
	rtcMaxPeers            = 4
	rtcMaxChunkGroups      = 32
	rtcMaxChunksPerMsg     = 512
	rtcBackpressure        = 2 * 1024 * 1024
)

var (
	rtcOnOpenHook = func(peerId string) {
		cs := C.CString(peerId)
		C.mangust_rtc_on_open(cs)
		C.free(unsafe.Pointer(cs))
	}
	rtcOnMessageHook = func(peerId string, data []byte) {
		if len(data) == 0 {
			return
		}
		cPeer := C.CString(peerId)
		C.mangust_rtc_on_message(cPeer, (*C.uint8_t)(unsafe.Pointer(&data[0])), C.int(len(data)))
		C.free(unsafe.Pointer(cPeer))
	}
	rtcOnCloseHook = func(peerId string) {
		cs := C.CString(peerId)
		C.mangust_rtc_on_close(cs)
		C.free(unsafe.Pointer(cs))
	}
)

// androidNet implements transport.Net directly using Go standard sockets while supplying
// local IPv4 addresses resolved in Kotlin directly to Pion ICE, bypassing Android SELinux netlink limits.
type androidNet struct {
	ifcs []*transport.Interface
}

var _ transport.Net = (*androidNet)(nil)

func newAndroidNet(localIpsCsv string) (*androidNet, error) {
	return &androidNet{ifcs: buildSyntheticInterfaces(localIpsCsv)}, nil
}

func buildSyntheticInterfaces(localIpsCsv string) []*transport.Interface {
	seen := make(map[string]bool)
	var out []*transport.Interface
	idx := 1

	addIp := func(ip net.IP, isLoopback bool) {
		ip4 := ip.To4()
		if ip4 == nil || seen[ip4.String()] {
			return
		}
		seen[ip4.String()] = true
		var name string
		var flags net.Flags
		var mask net.IPMask
		var mtu int
		if isLoopback || ip4.IsLoopback() {
			name = fmt.Sprintf("lo%d", idx)
			flags = net.FlagUp | net.FlagLoopback | net.FlagMulticast
			mask = net.CIDRMask(8, 32)
			mtu = 65536
		} else {
			name = fmt.Sprintf("wlan%d", idx)
			flags = net.FlagUp | net.FlagBroadcast | net.FlagMulticast
			mask = net.CIDRMask(24, 32)
			mtu = 1500
		}
		ifc := transport.NewInterface(net.Interface{
			Index: idx,
			MTU:   mtu,
			Name:  name,
			Flags: flags,
		})
		ifc.AddAddress(&net.IPNet{IP: ip4, Mask: mask})
		out = append(out, ifc)
		idx++
	}

	for _, part := range strings.Split(localIpsCsv, ",") {
		raw := strings.TrimSpace(part)
		if raw == "" {
			continue
		}
		if ip := net.ParseIP(raw); ip != nil {
			addIp(ip, ip.IsLoopback())
		}
	}
	// Fallback to loopback only when no LAN/Hotspot IPv4 addresses were supplied.
	if len(out) == 0 {
		addIp(net.ParseIP("127.0.0.1"), true)
	}
	return out
}

func (a *androidNet) Interfaces() ([]*transport.Interface, error) {
	cp := make([]*transport.Interface, len(a.ifcs))
	copy(cp, a.ifcs)
	return cp, nil
}

func (a *androidNet) InterfaceByIndex(index int) (*transport.Interface, error) {
	for _, ifc := range a.ifcs {
		if ifc.Index == index {
			return ifc, nil
		}
	}
	return nil, fmt.Errorf("%w: index=%d", transport.ErrInterfaceNotFound, index)
}

func (a *androidNet) InterfaceByName(name string) (*transport.Interface, error) {
	for _, ifc := range a.ifcs {
		if ifc.Name == name {
			return ifc, nil
		}
	}
	return nil, fmt.Errorf("%w: %s", transport.ErrInterfaceNotFound, name)
}

func (a *androidNet) ListenPacket(network, address string) (net.PacketConn, error) {
	return net.ListenPacket(network, address)
}

func (a *androidNet) ListenUDP(network string, locAddr *net.UDPAddr) (transport.UDPConn, error) {
	return net.ListenUDP(network, locAddr)
}

type androidTcpListener struct{ *net.TCPListener }

func (l androidTcpListener) AcceptTCP() (transport.TCPConn, error) { return l.TCPListener.AcceptTCP() }

func (a *androidNet) ListenTCP(network string, laddr *net.TCPAddr) (transport.TCPListener, error) {
	l, err := net.ListenTCP(network, laddr)
	if err != nil {
		return nil, err
	}
	return androidTcpListener{l}, nil
}

func (a *androidNet) Dial(network, address string) (net.Conn, error) {
	return net.Dial(network, address)
}

func (a *androidNet) DialUDP(network string, laddr, raddr *net.UDPAddr) (transport.UDPConn, error) {
	return net.DialUDP(network, laddr, raddr)
}

func (a *androidNet) DialTCP(network string, laddr, raddr *net.TCPAddr) (transport.TCPConn, error) {
	return net.DialTCP(network, laddr, raddr)
}

func (a *androidNet) ResolveIPAddr(network, address string) (*net.IPAddr, error) {
	return net.ResolveIPAddr(network, address)
}

func (a *androidNet) ResolveUDPAddr(network, address string) (*net.UDPAddr, error) {
	return net.ResolveUDPAddr(network, address)
}

func (a *androidNet) ResolveTCPAddr(network, address string) (*net.TCPAddr, error) {
	return net.ResolveTCPAddr(network, address)
}

type androidDialer struct{ *net.Dialer }

func (d androidDialer) Dial(network, address string) (net.Conn, error) {
	return d.Dialer.Dial(network, address)
}

func (a *androidNet) CreateDialer(d *net.Dialer) transport.Dialer { return androidDialer{d} }

type androidListenConfig struct{ *net.ListenConfig }

func (l androidListenConfig) Listen(ctx context.Context, network, address string) (net.Listener, error) {
	return l.ListenConfig.Listen(ctx, network, address)
}

func (l androidListenConfig) ListenPacket(ctx context.Context, network, address string) (net.PacketConn, error) {
	return l.ListenConfig.ListenPacket(ctx, network, address)
}

func (a *androidNet) CreateListenConfig(l *net.ListenConfig) transport.ListenConfig {
	return androidListenConfig{l}
}

type chunkGroup struct {
	total     int
	received  int
	chunks    [][]byte
	createdAt time.Time
}

type chunkAssembler struct {
	groups map[uint16]*chunkGroup
}

func newChunkAssembler() *chunkAssembler {
	return &chunkAssembler{groups: make(map[uint16]*chunkGroup)}
}

func (ca *chunkAssembler) feed(packet []byte) ([]byte, bool) {
	if len(packet) == 0 {
		return nil, false
	}
	switch packet[0] {
	case rtcPacketSingle:
		out := make([]byte, len(packet)-1)
		copy(out, packet[1:])
		return out, true

	case rtcPacketChunked:
		if len(packet) < 7 {
			return nil, false
		}
		msgID := binary.BigEndian.Uint16(packet[1:3])
		idx := int(binary.BigEndian.Uint16(packet[3:5]))
		total := int(binary.BigEndian.Uint16(packet[5:7]))
		if total <= 0 || total > rtcMaxChunksPerMsg || idx < 0 || idx >= total {
			return nil, false
		}
		grp, ok := ca.groups[msgID]
		if !ok || grp.total != total {
			if len(ca.groups) >= rtcMaxChunkGroups {
				var oldestID uint16
				var oldestAt time.Time
				first := true
				for id, g := range ca.groups {
					if first || g.createdAt.Before(oldestAt) {
						oldestID = id
						oldestAt = g.createdAt
						first = false
					}
				}
				if !first {
					delete(ca.groups, oldestID)
				}
			}
			grp = &chunkGroup{
				total:     total,
				chunks:    make([][]byte, total),
				createdAt: time.Now(),
			}
			ca.groups[msgID] = grp
		}
		if grp.chunks[idx] == nil {
			part := make([]byte, len(packet)-7)
			copy(part, packet[7:])
			grp.chunks[idx] = part
			grp.received++
		}
		if grp.received < grp.total {
			return nil, false
		}
		totalLen := 0
		for _, c := range grp.chunks {
			totalLen += len(c)
		}
		merged := make([]byte, 0, totalLen)
		for _, c := range grp.chunks {
			merged = append(merged, c...)
		}
		delete(ca.groups, msgID)
		return merged, true

	default:
		// Raw unframed payload fallback
		out := make([]byte, len(packet))
		copy(out, packet)
		return out, true
	}
}

func frameRtcPackets(payload []byte, nextMsgID *uint16) [][]byte {
	if len(payload) <= rtcMaxChunkBytes {
		pkt := make([]byte, 1+len(payload))
		pkt[0] = rtcPacketSingle
		copy(pkt[1:], payload)
		return [][]byte{pkt}
	}
	total := (len(payload) + rtcMaxChunkBytes - 1) / rtcMaxChunkBytes
	msgID := *nextMsgID
	*nextMsgID++
	out := make([][]byte, 0, total)
	for i := 0; i < total; i++ {
		start := i * rtcMaxChunkBytes
		end := start + rtcMaxChunkBytes
		if end > len(payload) {
			end = len(payload)
		}
		pkt := make([]byte, 7+(end-start))
		pkt[0] = rtcPacketChunked
		binary.BigEndian.PutUint16(pkt[1:3], msgID)
		binary.BigEndian.PutUint16(pkt[3:5], uint16(i))
		binary.BigEndian.PutUint16(pkt[5:7], uint16(total))
		copy(pkt[7:], payload[start:end])
		out = append(out, pkt)
	}
	return out
}

type rtcPeer struct {
	id          string
	pc          *webrtc.PeerConnection
	dc          *webrtc.DataChannel
	mu          sync.Mutex
	chunkAcc    *chunkAssembler
	nextMsgID   uint16
	awaitingKey bool
	createdAt   time.Time
	closed      bool
	closeOnce   sync.Once
}

func (p *rtcPeer) close(notify bool) {
	p.closeOnce.Do(func() {
		p.mu.Lock()
		p.closed = true
		dc := p.dc
		p.dc = nil
		pc := p.pc
		p.mu.Unlock()

		if dc != nil {
			_ = dc.Close()
		}
		if pc != nil {
			_ = pc.Close()
		}

		rtcPeersMu.Lock()
		if rtcPeers[p.id] == p {
			delete(rtcPeers, p.id)
		}
		rtcPeersMu.Unlock()

		if notify && rtcOnCloseHook != nil {
			rtcOnCloseHook(p.id)
		}
	})
}

func (p *rtcPeer) sendBinary(payload []byte) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed || p.dc == nil || p.dc.ReadyState() != webrtc.DataChannelStateOpen {
		return false
	}
	// Artifact-free backpressure: NEVER send subsequent P-frames (0x03) after dropping one!
	// Wait cleanly for the next IDR keyframe (0x02) or codec config (0x01) so H.264/HEVC never corrupts.
	if len(payload) > 0 {
		switch payload[0] {
		case 0x01, 0x02:
			p.awaitingKey = false
		case 0x03:
			if p.awaitingKey || p.dc.BufferedAmount() > rtcBackpressure {
				p.awaitingKey = true
				return true
			}
		}
	}
	frames := frameRtcPackets(payload, &p.nextMsgID)
	for _, f := range frames {
		if err := p.dc.Send(f); err != nil {
			return false
		}
	}
	return true
}

var (
	rtcPeersMu sync.Mutex
	rtcPeers   = make(map[string]*rtcPeer)
)

func createRtcAPI(localIpsCsv string) (*webrtc.API, error) {
	aNet, err := newAndroidNet(localIpsCsv)
	if err != nil {
		return nil, err
	}
	se := webrtc.SettingEngine{}
	se.SetNet(aNet)
	se.SetNetworkTypes([]webrtc.NetworkType{webrtc.NetworkTypeUDP4})
	if len(aNet.ifcs) == 1 && strings.HasPrefix(aNet.ifcs[0].Name, "lo") {
		se.SetIncludeLoopbackCandidate(true)
	}
	return webrtc.NewAPI(webrtc.WithSettingEngine(se)), nil
}

func parseStunServers(stunCsv string) []webrtc.ICEServer {
	var servers []webrtc.ICEServer
	var stunUrls []string
	for _, part := range strings.Split(stunCsv, ",") {
		u := strings.TrimSpace(part)
		if u == "" {
			continue
		}
		// Support TURN entries formatted as: turn:user:pass@host:port or turns:user:pass@host:port
		if (strings.HasPrefix(u, "turn:") || strings.HasPrefix(u, "turns:")) && strings.Contains(u, "@") {
			schemeIdx := strings.Index(u, ":")
			scheme := u[:schemeIdx]
			rest := u[schemeIdx+1:]
			atIdx := strings.LastIndex(rest, "@")
			creds := rest[:atIdx]
			hostPort := rest[atIdx+1:]
			user, pass := creds, ""
			if colon := strings.Index(creds, ":"); colon >= 0 {
				user = creds[:colon]
				pass = creds[colon+1:]
			}
			servers = append(servers, webrtc.ICEServer{
				URLs:           []string{scheme + ":" + hostPort},
				Username:       user,
				Credential:     pass,
				CredentialType: webrtc.ICECredentialTypePassword,
			})
		} else {
			stunUrls = append(stunUrls, u)
		}
	}
	if len(stunUrls) > 0 {
		servers = append([]webrtc.ICEServer{{URLs: stunUrls}}, servers...)
	}
	return servers
}

func rtcHandleOffer(peerId, offerSdp, localIpsCsv, stunCsv string) (string, int, error) {
	if peerId == "" || offerSdp == "" {
		return "", 0, errors.New("missing peerId or offerSdp")
	}

	rtcPeersMu.Lock()
	if existing, ok := rtcPeers[peerId]; ok {
		delete(rtcPeers, peerId)
		rtcPeersMu.Unlock()
		existing.close(false)
		rtcPeersMu.Lock()
	}
	// Prune closed peers and enforce max concurrent peers
	for id, p := range rtcPeers {
		st := p.pc.ConnectionState()
		if st == webrtc.PeerConnectionStateClosed || st == webrtc.PeerConnectionStateFailed {
			delete(rtcPeers, id)
			go p.close(false)
		}
	}
	if len(rtcPeers) >= rtcMaxPeers {
		var oldest *rtcPeer
		for _, p := range rtcPeers {
			if oldest == nil || p.createdAt.Before(oldest.createdAt) {
				oldest = p
			}
		}
		if oldest != nil {
			delete(rtcPeers, oldest.id)
			go oldest.close(false)
		}
	}
	rtcPeersMu.Unlock()

	api, err := createRtcAPI(localIpsCsv)
	if err != nil {
		return "", 0, err
	}

	pc, err := api.NewPeerConnection(webrtc.Configuration{
		ICEServers: parseStunServers(stunCsv),
	})
	if err != nil {
		return "", 0, err
	}

	peer := &rtcPeer{
		id:        peerId,
		pc:        pc,
		chunkAcc:  newChunkAssembler(),
		createdAt: time.Now(),
	}

	rtcPeersMu.Lock()
	rtcPeers[peerId] = peer
	rtcPeersMu.Unlock()

	pc.OnConnectionStateChange(func(state webrtc.PeerConnectionState) {
		if state == webrtc.PeerConnectionStateFailed || state == webrtc.PeerConnectionStateClosed {
			peer.close(true)
		}
	})

	pc.OnDataChannel(func(dc *webrtc.DataChannel) {
		if dc.Label() != "mangust-stream" {
			return
		}
		dc.OnOpen(func() {
			peer.mu.Lock()
			if peer.closed {
				peer.mu.Unlock()
				return
			}
			peer.dc = dc
			peer.mu.Unlock()
			if rtcOnOpenHook != nil {
				rtcOnOpenHook(peer.id)
			}
		})
		dc.OnClose(func() {
			peer.close(true)
		})
		dc.OnMessage(func(msg webrtc.DataChannelMessage) {
			peer.mu.Lock()
			full, ready := peer.chunkAcc.feed(msg.Data)
			peer.mu.Unlock()
			if ready && rtcOnMessageHook != nil {
				rtcOnMessageHook(peer.id, full)
			}
		})
	})

	offer := webrtc.SessionDescription{
		Type: webrtc.SDPTypeOffer,
		SDP:  offerSdp,
	}
	if err := pc.SetRemoteDescription(offer); err != nil {
		peer.close(false)
		return "", 0, err
	}

	answer, err := pc.CreateAnswer(nil)
	if err != nil {
		peer.close(false)
		return "", 0, err
	}

	gatherDone := webrtc.GatheringCompletePromise(pc)
	if err := pc.SetLocalDescription(answer); err != nil {
		peer.close(false)
		return "", 0, err
	}

	select {
	case <-gatherDone:
	case <-time.After(450 * time.Millisecond):
	}

	localDesc := pc.LocalDescription()
	if localDesc == nil || localDesc.SDP == "" {
		peer.close(false)
		return "", 0, errors.New("empty local SDP after ICE gathering")
	}
	candCount := strings.Count(localDesc.SDP, "a=candidate:")
	return localDesc.SDP, candCount, nil
}

func rtcSendBinary(peerId string, payload []byte) bool {
	if len(payload) == 0 {
		return false
	}
	rtcPeersMu.Lock()
	var targets []*rtcPeer
	if peerId == "*" {
		for _, p := range rtcPeers {
			targets = append(targets, p)
		}
	} else if p, ok := rtcPeers[peerId]; ok {
		targets = append(targets, p)
	}
	rtcPeersMu.Unlock()

	if len(targets) == 0 {
		return false
	}
	anyOk := false
	for _, p := range targets {
		if p.sendBinary(payload) {
			anyOk = true
		}
	}
	return anyOk
}

func rtcClosePeer(peerId string) {
	rtcPeersMu.Lock()
	p := rtcPeers[peerId]
	rtcPeersMu.Unlock()
	if p != nil {
		p.close(true)
	}
}

func rtcCloseAll() {
	rtcPeersMu.Lock()
	all := make([]*rtcPeer, 0, len(rtcPeers))
	for _, p := range rtcPeers {
		all = append(all, p)
	}
	rtcPeers = make(map[string]*rtcPeer)
	rtcPeersMu.Unlock()
	for _, p := range all {
		p.close(true)
	}
}

//export GoRtcHandleOffer
func GoRtcHandleOffer(cPeerId *C.char, cOfferSdp *C.char, cLocalIps *C.char, cStunUrls *C.char) *C.char {
	type offerResp struct {
		OK         bool   `json:"ok"`
		SDP        string `json:"sdp,omitempty"`
		Candidates int    `json:"candidates"`
		Error      string `json:"error,omitempty"`
	}
	peerId := C.GoString(cPeerId)
	offerSdp := C.GoString(cOfferSdp)
	localIps := C.GoString(cLocalIps)
	stunUrls := C.GoString(cStunUrls)

	sdp, cands, err := rtcHandleOffer(peerId, offerSdp, localIps, stunUrls)
	var b []byte
	if err != nil {
		b, _ = json.Marshal(offerResp{OK: false, Error: err.Error()})
	} else {
		b, _ = json.Marshal(offerResp{OK: true, SDP: sdp, Candidates: cands})
	}
	return C.CString(string(b))
}

//export GoRtcSendBinary
func GoRtcSendBinary(cPeerId *C.char, data unsafe.Pointer, length C.int) C.int {
	if length <= 0 || data == nil {
		return 0
	}
	peerId := C.GoString(cPeerId)
	slice := C.GoBytes(data, length)
	if rtcSendBinary(peerId, slice) {
		return 1
	}
	return 0
}

//export GoRtcClosePeer
func GoRtcClosePeer(cPeerId *C.char) {
	rtcClosePeer(C.GoString(cPeerId))
}

//export GoRtcCloseAll
func GoRtcCloseAll() {
	rtcCloseAll()
}
