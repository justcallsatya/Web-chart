// 1) Replace these two values with your Supabase project details.
const SUPABASE_URL = "https://wsmxochkjyotgwovjyay.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_BT7KcEL9NdMaGb4nEiFwRQ_iXcDDSf4";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const $ = id => document.getElementById(id);
let mode = "login", currentUser = null, profile = null, activeRoom = null, messageChannel = null;
let rooms = [];

function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2400)}
function status(id,msg){$(id).textContent=msg}
function show(id){$(id).classList.remove("hidden")}
function hide(id){$(id).classList.add("hidden")}
function setTheme(v){document.documentElement.dataset.theme=v;localStorage.setItem("olw-theme",v);if($("themeSelect"))$("themeSelect").value=v}
setTheme(localStorage.getItem("olw-theme")||"dark");

function setAuthMode(next){mode=next;$("loginTab").classList.toggle("active",mode==="login");$("signupTab").classList.toggle("active",mode==="signup");$("authSubmit").textContent=mode==="login"?"Log in":"Create account";$("password").autocomplete=mode==="login"?"current-password":"new-password";status("authStatus","")}
$("loginTab").onclick=()=>setAuthMode("login");$("signupTab").onclick=()=>setAuthMode("signup");

$("authForm").onsubmit=async e=>{e.preventDefault();status("authStatus","Please wait…");const email=$("email").value.trim(),password=$("password").value;
  const result=mode==="login"?await db.auth.signInWithPassword({email,password}):await db.auth.signUp({email,password});
  if(result.error){status("authStatus",result.error.message);return}
  if(mode==="signup"&&!result.data.session){status("authStatus","Check your email to confirm your account, then log in.");return}
  await boot(result.data.user||result.data.session?.user);
};
$("forgotBtn").onclick=async()=>{const email=$("email").value.trim();if(!email){status("authStatus","Enter your email address first.");return}const r=await db.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});status("authStatus",r.error?r.error.message:"Password reset email sent.")};

async function boot(user){if(!user)return;currentUser=user;hide("authView");const {data,error}=await db.from("profiles").select("*").eq("id",user.id).maybeSingle();if(error){show("authView");status("authStatus",error.message);return}profile=data;
  if(!profile?.username){$("username").value=(user.email||"").split("@")[0]||"";show("profileView");hide("mainView");return}
  await enterApp();
}
async function uploadAvatar(file){if(!file)return profile?.avatar_url||null;if(file.size>3*1024*1024)throw new Error("Image must be 3 MB or smaller.");if(!file.type.startsWith("image/"))throw new Error("Choose an image file.");const ext=(file.name.split(".").pop()||"jpg").toLowerCase().replace(/[^a-z0-9]/g,"");const path=`${currentUser.id}/${Date.now()}.${ext}`;const {error}=await db.storage.from("avatars").upload(path,file,{upsert:true,contentType:file.type});if(error)throw error;return db.storage.from("avatars").getPublicUrl(path).data.publicUrl}
function avatarHTML(url){return url?`<img src="${url}" alt="Profile picture">`:"♡"}
$("avatarFile").onchange=e=>{const f=e.target.files[0];if(f){const u=URL.createObjectURL(f);$("avatarPreview").innerHTML=`<img src="${u}">`}};
$("profileForm").onsubmit=async e=>{e.preventDefault();try{status("profileStatus","Saving…");const username=$("username").value.trim();if(!username)throw new Error("Enter a username.");const avatar=await uploadAvatar($("avatarFile").files[0]);const {data,error}=await db.from("profiles").upsert({id:currentUser.id,username,avatar_url:avatar,updated_at:new Date().toISOString()}).select().single();if(error)throw error;profile=data;await enterApp()}catch(err){status("profileStatus",err.message)}};

async function enterApp(){hide("authView");hide("profileView");show("mainView");$("myUsername").textContent=profile.username;$("myEmail").textContent=currentUser.email;$("myAvatar").innerHTML=avatarHTML(profile.avatar_url);$("welcomeText").textContent=`Welcome, ${profile.username}`;await loadRooms()}
async function loadRooms(){const {data,error}=await db.from("user_room_history").select("room_id,last_seen,rooms(id,name,code)").eq("user_id",currentUser.id).order("last_seen",{ascending:false});if(error){toast(error.message);return}rooms=(data||[]).filter(x=>x.rooms).map(x=>({...x.rooms,last_seen:x.last_seen}));$("roomList").innerHTML="";rooms.forEach(r=>{const wrap=document.createElement("div");wrap.className="room-item";const b=document.createElement("button");b.className="room-open"+(activeRoom?.id===r.id?" active":"");b.textContent=r.name;b.title=`${r.name} · ${r.code}`;b.onclick=()=>openRoom(r);const x=document.createElement("button");x.className="remove-room";x.textContent="×";x.title="Remove from your room history";x.onclick=async()=>{if(!confirm("Remove this room from your history? The room and its messages will not be deleted."))return;await db.from("user_room_history").delete().eq("user_id",currentUser.id).eq("room_id",r.id);if(activeRoom?.id===r.id){activeRoom=null;hide("chatView");show("emptyState")}loadRooms()};wrap.append(b,x);$("roomList").append(wrap)})}
$("refreshRooms").onclick=loadRooms;
$("createForm").onsubmit=async e=>{e.preventDefault();const name=$("newRoomName").value.trim();const {data,error}=await db.rpc("create_room",{p_name:name});if(error){toast(error.message);return}const room=Array.isArray(data)?data[0]:data;$("newRoomName").value="";$("createForm").parentElement.open=false;await loadRooms();await openRoom(room);toast("Room created. Share its code to invite someone.")};
$("joinForm").onsubmit=async e=>{e.preventDefault();const code=$("joinCode").value.trim().toUpperCase();const {data,error}=await db.rpc("join_room",{p_code:code});if(error){toast(error.message);return}const room=Array.isArray(data)?data[0]:data;$("joinCode").value="";$("joinForm").parentElement.open=false;await loadRooms();await openRoom(room);toast("Joined room.")};

async function openRoom(room){activeRoom=room;show("chatView");hide("emptyState");$("roomTitle").textContent=room.name;$("roomCodeLabel").textContent=`Room code: ${room.code}`;await db.from("user_room_history").upsert({user_id:currentUser.id,room_id:room.id,last_seen:new Date().toISOString()},{onConflict:"user_id,room_id"});await loadMessages();if(messageChannel)db.removeChannel(messageChannel);messageChannel=db.channel("room-"+room.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:`room_id=eq.${room.id}`},payload=>renderMessage(payload.new)).subscribe()}
async function loadMessages(){const {data,error}=await db.from("messages").select("id,room_id,user_id,body,created_at,profiles(username)").eq("room_id",activeRoom.id).order("created_at",{ascending:true}).limit(500);if(error){toast(error.message);return}$("messages").innerHTML="";(data||[]).forEach(renderMessage);$("messages").scrollTop=$("messages").scrollHeight}
function renderMessage(m){if(!activeRoom||m.room_id!==activeRoom.id||document.querySelector(`[data-message="${m.id}"]`))return;const el=document.createElement("article");el.className="message"+(m.user_id===currentUser.id?" mine":"");el.dataset.message=m.id;const name=m.profiles?.username||(m.user_id===currentUser.id?profile.username:"Member");const strong=document.createElement("strong");strong.textContent=name;const p=document.createElement("p");p.textContent=m.body;const time=document.createElement("time");time.textContent=new Date(m.created_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});el.append(strong,p,time);$("messages").append(el);$("messages").scrollTop=$("messages").scrollHeight}
$("messageForm").onsubmit=async e=>{e.preventDefault();if(!activeRoom)return;const body=$("messageInput").value.trim();if(!body)return;const {error}=await db.from("messages").insert({room_id:activeRoom.id,user_id:currentUser.id,body});if(error){toast(error.message);return}$("messageInput").value=""};
$("shareCodeBtn").onclick=async()=>{if(!activeRoom)return;const text=`Join my room "${activeRoom.name}" on Our Little World. Room code: ${activeRoom.code}`;try{if(navigator.share)await navigator.share({title:"Our Little World room",text});else{await navigator.clipboard.writeText(text);toast("Room invite copied.")}}catch(e){if(e.name!=="AbortError")toast("Could not share. Room code: "+activeRoom.code)}};

$("settingsBtn").onclick=()=>{show("settingsPanel");$("settingsName").textContent=profile.username;$("settingsEmail").textContent=currentUser.email;$("settingsAvatar").innerHTML=avatarHTML(profile.avatar_url);$("editUsername").value=profile.username;$("themeSelect").value=document.documentElement.dataset.theme};
$("closeSettings").onclick=()=>hide("settingsPanel");$("themeSelect").onchange=e=>setTheme(e.target.value);
$("editProfileForm").onsubmit=async e=>{e.preventDefault();try{const username=$("editUsername").value.trim();if(!username)throw new Error("Enter a username.");const avatar=await uploadAvatar($("editAvatarFile").files[0]);const {data,error}=await db.from("profiles").update({username,avatar_url:avatar,updated_at:new Date().toISOString()}).eq("id",currentUser.id).select().single();if(error)throw error;profile=data;await enterApp();$("settingsName").textContent=profile.username;$("settingsAvatar").innerHTML=avatarHTML(profile.avatar_url);toast("Profile updated.")}catch(err){status("settingsStatus",err.message)}};
$("logoutBtn").onclick=async()=>{await db.auth.signOut();if(messageChannel)await db.removeChannel(messageChannel);currentUser=null;profile=null;activeRoom=null;hide("mainView");show("authView");$("authForm").reset();setAuthMode("login")};

(async()=>{const {data}=await db.auth.getSession();if(data.session)await boot(data.session.user)})();
