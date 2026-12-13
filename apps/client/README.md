# Client demo boundaries

The client currently demonstrates the room and chat flow with local session
preferences, seeded data, simulated delivery, and mock packet-inspector output.
It is not an authenticated or production messaging client: entering a room does
not establish a live connection, and the mock secure mode must not be treated as
real end-to-end encryption or confidentiality.

## Live transport seam

- Feature stores use `RelayClientAdapter` from `src/transport/relay-adapter.ts`.
  A future transport should implement this interface rather than making UI
  components depend on a concrete adapter.
- `src/transport/index.ts` selects the configured adapter factory. The normal
  client mode is mock; these pages do not enable or connect the WebSocket
  adapter.
- `src/app/relay-bridge.ts` maps adapter push events and wire frames into feature
  stores. Extend this boundary when introducing live room, message, member, or
  file events.
- `src/transport/wire-frame-store.ts` is the capture seam consumed by the
  inspector. The inspector also builds illustrative packets from mock timeline
  data, so those packets are not evidence of a live network exchange.
- Session profile and algorithm preferences are local UI state. A future live
  session must define server acknowledgement, error reporting, identity
  authority, key establishment, and real cryptographic operations before
  presenting these values as negotiated or secure.

Keep transport activation, authentication, server authority, and production
cryptography out of the setup, lobby, and room presentation until those
contracts are implemented explicitly.
