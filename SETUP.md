# Nudgely · Google setup (one time)

Nudgely signs in to your own Google account straight from the browser. There is no server. You need a free Google Cloud "Client ID" once.

1. Open https://console.cloud.google.com and sign in with the Google account you use for your calendar.
2. Create a new project named **Nudgely**.
3. **APIs & Services > Library**: search **Google Calendar API** and press **Enable**.
4. **Google Auth Platform** (older screens call it **OAuth consent screen**): press Get started, app name **Nudgely**, your email as support and contact email, audience **External**. Save.
5. **Audience > Test users**: add your own Gmail address. (While the app stays in "Testing", only test users can sign in.)
6. **Clients > Create client** (or **Credentials > Create credentials > OAuth client ID**): application type **Web application**, name Nudgely.
7. **Authorised JavaScript origins**: add `https://bkar81.github.io`. Leave **Authorised redirect URIs** empty. Press Create.
8. Copy the **Client ID** (it ends with `.apps.googleusercontent.com`).
9. Open Nudgely > Settings (gear) > paste the Client ID > **Connect Google**.
10. Google shows "Google hasn't verified this app". That is normal for your own personal app: press **Continue** and allow the calendar access.
11. Do the same Connect on your phone and on your PC. Both use the same Client ID and share notes through the **Nudgely** calendars.

Nudgely 1.1.0 asks Google for a few more permissions than 1.0.0 (to make category calendars, share them, and edit items in categories shared with you). If you connected with 1.0.0, the chip shows **Reconnect** once: tap it and allow all the boxes.

## Share a category (for example with your wife)
1. In Google Cloud, open **Google Auth Platform › Audience › Test users** and add her Gmail address. While the app is in "Testing", only test users can sign in.
2. In Nudgely, open **Categories**, pick a category (for example Shopping list), press **Share**, type her Gmail, choose **Can edit** or **Read only**, and confirm. Google emails her an invitation.
3. Press **Copy invite link** and send it to her yourself (WhatsApp, SMS). The link opens Nudgely with your Client ID filled in and the category ready to join. Nudgely never sends anything by itself.
4. She opens the link, presses **Connect Google** and signs in with **her own** Google account, allowing all the boxes.
5. The category appears in her **Categories** within about 30 seconds. If not, she can use **Categories › Join it** and paste the list code (Share › Copy list code).
6. **Can edit**: she can add, change, delete, tick and reorder items. **Read only**: she sees everything and gets the alerts, but can't change anything.
7. To stop sharing, open **Share** and press the bin next to her address.

## Categories, reminders and notes
- **General** is private and lives in the **Nudgely** calendar. Every other category is its own calendar named **Nudgely · <name>**, so it can be shared on its own.
- New category calendars are hidden in the Google Calendar view, so your calendar stays clean. Tick them under *My calendars* if you want to see them there.
- A **reminder** has a time and nudges you. A **note / checklist item** has no time and no alert (add a time any time to make it a reminder).
- Google keeps alerts per person, so each person's Nudgely sets their own alerts on shared items.

## Good to know
- Nudgely writes only to its own calendars (**Nudgely** and **Nudgely · …**). Your other calendars are read only, to show and read out today's events.
- Offline: everything is saved on the device first. Changes wait (the number on the sync chip) and go up by themselves when you're back online. Tap the chip to sync at any time.
- To keep your Google Calendar view clean, untick **Nudgely** under *My calendars*. Hidden calendars normally still send alerts, but check once on your phone that a test note's alert arrives.
- "Extra Google alerts" (Settings): Google can't alert after an event starts, so a nagging note's event is placed a little after the real due time, with alerts counted back from it. The real due time is in the event's description and in the app.
- Google sign-in lasts about an hour. When the chip at the top says **Reconnect**, tap it.
- If Connect fails with a permission error, turn on **Use full calendar permission** in Settings and connect again.
