// Cloud Functions لإرسال إشعارات FCM (محتاجة خطة Blaze).
const { onDocumentCreated, onDocumentUpdated } = require("firebase-functions/v2/firestore");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();
const db = getFirestore();
const REGION = { region: "europe-west1" };

async function tokensOf(uids) {
  const out = [];
  for (const uid of uids.filter(Boolean)) {
    const s = await db.doc("users/" + uid).get();
    ((s.exists && s.data().fcmTokens) || []).forEach((t) => out.push({ uid, token: t }));
  }
  return out;
}

async function push(list, title, body) {
  if (!list.length) return;
  for (let i = 0; i < list.length; i += 500) {
    const chunk = list.slice(i, i + 500);
    const res = await getMessaging().sendEachForMulticast({
      tokens: chunk.map((x) => x.token),
      notification: { title, body },
      webpush: { notification: { icon: "/logo.jpeg", dir: "rtl", lang: "ar" } }
    });
    // نمسح التوكنات الميتة
    await Promise.all(res.responses.map(async (r, k) => {
      const code = r.error && r.error.code;
      if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") {
        await db.doc("users/" + chunk[k].uid).update({ fcmTokens: FieldValue.arrayRemove(chunk[k].token) }).catch(() => {});
      }
    }));
  }
}

async function approvedUsers(role, vehicleType) {
  let q = db.collection("users").where("role", "==", role).where("approved", "==", true);
  if (vehicleType) q = q.where("vehicleType", "==", vehicleType);
  const snap = await q.limit(500).get();
  return snap.docs.map((d) => d.id);
}

// رحلة جديدة ← كل الكباتن المعتمدين بنفس نوع المركبة
exports.onRideCreated = onDocumentCreated({ ...REGION, document: "rides/{rideId}" }, async (event) => {
  const r = event.data.data();
  if (!r || r.status !== "open") return;
  const uids = await approvedUsers("driver", r.vehicleType || "car");
  await push(await tokensOf(uids), "طلب رحلة جديد", (r.pickup || "") + " ← " + (r.dropoff || "") + " • " + (r.proposedFare || "") + " ج");
});

// عرض جديد / تغيّر الحالة
exports.onRideUpdated = onDocumentUpdated({ ...REGION, document: "rides/{rideId}" }, async (event) => {
  const b = event.data.before.data(), a = event.data.after.data();
  if (!b || !a) return;
  if ((a.offers || []).length > (b.offers || []).length) {
    await push(await tokensOf([a.riderId]), "عرض جديد على رحلتك", "وصلك عرض سعر جديد");
  }
  if (a.status !== b.status) {
    if (["arrived", "in_progress", "completed", "cancelled"].includes(a.status)) {
      const txt = { arrived: "الكابتن وصل", in_progress: "الرحلة بدأت", completed: "تم إنهاء الرحلة", cancelled: "تم إلغاء الرحلة" }[a.status];
      await push(await tokensOf([a.riderId]), "تحديث الرحلة", txt);
    }
    if (["accepted", "cancelled"].includes(a.status) && a.driverId) {
      await push(await tokensOf([a.driverId]), "تحديث الرحلة", a.status === "accepted" ? "الراكب قبل عرضك" : "تم إلغاء الرحلة");
    }
  }
});

// رسالة شات جديدة ← الطرف التاني
exports.onChatMessage = onDocumentCreated({ ...REGION, document: "rides/{rideId}/messages/{msgId}" }, async (event) => {
  const m = event.data.data();
  const ride = (await db.doc("rides/" + event.params.rideId).get()).data();
  if (!m || !ride) return;
  const sender = m.role === "driver" ? ride.driverId : ride.riderId;
  const target = m.role === "driver" ? ride.riderId : ride.driverId;
  if (!target || target === sender) return;
  await push(await tokensOf([target]), m.senderName || "رسالة جديدة", String(m.text || "").slice(0, 120));
});

// طلب دليفري جديد ← المناديب المعتمدين
exports.onOrderCreated = onDocumentCreated({ ...REGION, document: "orders/{orderId}" }, async (event) => {
  const o = event.data.data();
  if (!o || o.status !== "received") return;
  await push(await tokensOf(await approvedUsers("delivery")), "طلب توصيل جديد", String(o.details || "").slice(0, 100));
});

// تغيّر حالة الطلب ← صاحب الطلب
exports.onOrderUpdated = onDocumentUpdated({ ...REGION, document: "orders/{orderId}" }, async (event) => {
  const b = event.data.before.data(), a = event.data.after.data();
  if (!b || !a || a.status === b.status) return;
  const txt = { confirmed: "تم تأكيد طلبك وجاري التوصيل", delivered: "تم توصيل طلبك", cancelled: "تم إلغاء طلبك" }[a.status];
  if (txt) await push(await tokensOf([a.userId]), "تحديث طلبك", txt);
});
