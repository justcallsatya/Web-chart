# Our Little World

## Included
- Email/password account creation and login, plus password reset.
- First-login profile setup: required username and optional profile picture.
- Edit username/profile picture from Settings.
- Compact, collapsible Create Room and Join Room sections.
- Room history with rejoin and remove-from-history controls.
- Share room invite/code using the device share sheet or clipboard.
- Settings panel with Light/Dark theme and Log out.
- Fixed-height app layout; only the message list and room list scroll internally.

## Setup
1. Create a Supabase project.
2. In Supabase **SQL Editor**, run `supabase/schema.sql`.
3. In Supabase **Authentication → Providers → Email**, enable Email. Choose whether email confirmation is required.
4. In **Authentication → URL Configuration**, add your local/deployed site URL to the allowed redirect URLs.
5. Open `app.js` and replace `YOUR_SUPABASE_URL` and `YOUR_SUPABASE_ANON_KEY` with your project's URL and anon/public key. Never use the service_role key in browser code.
6. Deploy the contents of this folder to GitHub Pages or Netlify. For Netlify, set publish directory to `.` and leave build command blank.

## Notes
- Both people need their own email accounts and must sign in.
- A room code is a join credential. Share it only with people you want in the room.
- "Remove from history" only hides the room from that user's list; it does not delete the room or its messages.
- Messages have no app-level total count limit. The UI loads the latest 500 messages when a room is opened; realtime messages appear as they arrive. Supabase database/storage/bandwidth quotas still apply.
- Avatar uploads are limited to 3 MB and stored in the public `avatars` bucket. Anyone who has the public image URL can view the image.
- This is a starter implementation. For production use, consider rate limits, moderation/reporting, stronger room invitation controls, and pagination for older messages.
