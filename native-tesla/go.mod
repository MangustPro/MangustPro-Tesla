module pro.mangust.tesla/native-tesla

go 1.23

// Official Tesla Apache-2.0 Vehicle Command SDK can be added when compiling native .so with Android NDK:
// go get github.com/teslamotors/vehicle-command@latest

require github.com/teslamotors/vehicle-command v0.4.1

require (
	github.com/cronokirby/saferith v0.33.0 // indirect
	github.com/golang-jwt/jwt/v5 v5.2.2 // indirect
	google.golang.org/protobuf v1.34.2 // indirect
)
