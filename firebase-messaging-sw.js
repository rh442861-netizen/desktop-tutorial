// Service worker لإشعارات FCM (لازم يفضل في جذر الموقع بنفس الاسم ده)
importScripts("https://www.gstatic.com/firebasejs/11.0.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/11.0.1/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyCiEfwThH0VIHIjgqHbMb4X2PpvDcy7sdI",
  authDomain: "genieapp-eca9d.firebaseapp.com",
  projectId: "genieapp-eca9d",
  storageBucket: "genieapp-eca9d.firebasestorage.app",
  messagingSenderId: "89515367562",
  appId: "1:89515367562:web:88e25d56b4d162a1b46173"
});

// الرسائل اللي فيها حقل notification بيعرضها المتصفح لوحده وهي في الخلفية.
firebase.messaging();

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) { if ("focus" in list[i]) return list[i].focus(); }
      return clients.openWindow("/");
    })
  );
});
