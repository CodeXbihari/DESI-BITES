# Staff login and delivery workflow

The staff flow runs only in the isolated Firebase emulator app. Staff use the
existing verified phone OTP login. After their first sign-in, they share the
Firebase UID shown in Profile with the shop owner. The owner grants access from
**Shop administration → Staff**. The server verifies the UID has a phone
account and stores an active delivery membership under the demo shop.

Access is checked by the `staffManage` callable on every operation. A delivery
staff member can list only orders assigned to their UID in that shop and can
move an assignment through `assigned → accepted → picked_up →
out_for_delivery → delivered`. Each transition uses a version check and writes
a server timestamped delivery history event. Firestore rules do not permit
staff to read or update orders directly. Owners can activate, deactivate, or
remove staff, and assign ready delivery orders. Removed or inactive staff
cannot update an order; the owner may reassign it to an active member.

No local PIN, browser storage, or frontend role flag grants access. The demo
does not use production Firebase or collect payment. Delivery progress is also
included in customer order details when the customer refreshes or the automatic
status refresh runs.

Build and run the isolated auth, Firestore, and Functions suite with:

```sh
npm --prefix functions run build
npm --prefix functions run test:emulator
```

The emulator runner requires Java 21 or newer. The owner first signs in with a
synthetic Auth emulator phone, receives an owner grant using the existing local
owner setup, then opens Staff from Shop administration. Delivery staff sign in
with their own emulator phone and are routed to their assigned deliveries once
the server confirms active membership.
