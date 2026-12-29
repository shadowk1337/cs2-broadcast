local o=obslua
local key="bo3.play_or_return"
local hotkey, active, started, last
local live="Scene"
local scene="BO3 Replay"
local media="BO3 Replay Clip"
local folder=os.getenv("USERPROFILE"):gsub("\\","/").."/Videos/CS2-Replays/"
local base=script_path()
-- Node controller selects one transition before playback. Lua keeps it for entry and exit.
local chosen_transition
local function transition_name()
  local t=o.obs_frontend_get_current_transition()
  if not t then return nil end
  local n=o.obs_source_get_name(t)
  o.obs_source_release(t)
  return n
end
local function set_transition(name)
  -- OBS frontend transitions are not regular sources. Calling their internal
  -- API through LuaJIT FFI can crash OBS, so leave the current transition alone.
  return false
end
local function choose_replay_transition()
  chosen_transition=transition_name() or "Stinger (2)"
  o.script_log(o.LOG_INFO,"Replay transition locked for entry and exit: "..chosen_transition)
  return chosen_transition
end
local function start_controller()
  local ffi=require('ffi')
  ffi.cdef[[
    unsigned long __stdcall GetCurrentProcessId(void);
    void* __stdcall ShellExecuteA(void*, const char*, const char*, const char*, const char*, int);
  ]]
  local pid=tonumber(ffi.load('kernel32').GetCurrentProcessId())
  local result=ffi.load('shell32').ShellExecuteA(nil,'open',
    'C:\\Program Files\\nodejs\\node.exe','"'..base..'obs-start.cjs" '..pid,base,0)
  if tonumber(ffi.cast('intptr_t',result))<=32 then error("Cannot launch Node.js") end
end
local function start_buffer()
  o.timer_remove(start_buffer)
  if not o.obs_frontend_replay_buffer_active() then
    o.obs_frontend_replay_buffer_start()
  end
end
local function current()
  local s=o.obs_frontend_get_current_scene()
  if not s then return "" end
  local name=o.obs_source_get_name(s)
  o.obs_source_release(s)
  return name
end
local function switch(name)
  local s=o.obs_get_source_by_name(name)
  if s then
    o.obs_frontend_set_current_scene(s)
    o.obs_source_release(s)
  end
end
local function back()
  active=false
  o.timer_remove(check_clip)
  if current()==scene then
    if chosen_transition then set_transition(chosen_transition) end
    switch(live)
  end
end
function check_clip()
  if current()~=scene then
    if os.time()-started>1 then back() end
    return
  end
  local src=o.obs_get_source_by_name(media)
  if not src then back() return end
  local state=o.obs_source_media_get_state(src)
  o.obs_source_release(src)
  if state==o.OBS_MEDIA_STATE_ENDED or state==o.OBS_MEDIA_STATE_ERROR or
     os.time()-started>20 or (os.time()-started>=3 and state==o.OBS_MEDIA_STATE_STOPPED) then back() end
end
local function show(file)
  if active or current()~=live or not file then return end
  local path=file:gsub("\\","/")
  if path:sub(1,#folder)~=folder or not path:sub(#folder+1):match("^Live_[AB]_%d+%.mp4$") then return end
  local v=io.open(path,"rb")
  if not v then return end
  v:close()
  local dest=o.obs_get_source_by_name(scene)
  if not dest then o.script_log(o.LOG_WARNING,"Missing BO3 Replay scene") return end
  o.obs_source_release(dest)
  local src=o.obs_get_source_by_name(media)
  if not src then o.script_log(o.LOG_WARNING,"Missing BO3 Replay Clip") return end
  if o.obs_source_get_id(src)~="ffmpeg_source" then o.obs_source_release(src) return end
  local settings=o.obs_data_create()
  o.obs_data_set_string(settings,"local_file",path)
  o.obs_data_set_bool(settings,"is_local_file",true)
  o.obs_data_set_bool(settings,"looping",false)
  o.obs_data_set_bool(settings,"restart_on_activate",true)
  o.obs_data_set_bool(settings,"close_when_inactive",true)
  o.obs_source_update(src,settings)
  o.obs_data_release(settings)
  o.obs_source_release(src)
  last=file
  started=os.time()
  active=true
  choose_replay_transition()
  switch(scene)
  o.timer_add(check_clip,100)
end
local seen,heartbeat,oldstate
local function play(pressed)
  if pressed and active then back() end
end
local function bridge()
  local now=os.time()
  local state="off"
  if active and current()==scene then state="playing"
  elseif active then state="switching"
  elseif current()~=live then state="scene"
  elseif o.obs_frontend_replay_buffer_active() then state="ready" end
  if heartbeat~=now or oldstate~=state then
    local h=io.open(folder.."obs-status.txt","w")
    if h then h:write(now," ",state);h:close() end
    heartbeat=now;oldstate=state
  end
  local f=io.open(folder.."desk.txt","r")
  if not f then return end
  local stamp=tonumber(f:read("*l"))
  local id=f:read("*l")
  local action=f:read("*l")
  local file=f:read("*l")
  f:close()
  if not stamp or not id or seen==id or now-stamp>3 or stamp>now then return end
  seen=id
  if action=="stop" then play(true)
  elseif action=="play" and state=="ready" then show(file)
  elseif action=="save" and state=="ready" then
    local buffer=o.obs_frontend_get_replay_buffer_output()
    if buffer then
      o.proc_handler_call(o.obs_output_get_proc_handler(buffer),"save",nil)
      o.obs_output_release(buffer)
    end
  end
end
function script_description()
  return "BO3 Replay Desk | http://127.0.0.1:3219/ | F9 returns to Scene. Test offline first."
end
function script_load(settings)
  local ok,err=pcall(start_controller)
  if not ok then o.script_log(o.LOG_ERROR,tostring(err)) end
  o.timer_add(start_buffer,2500)
  hotkey=o.obs_hotkey_register_frontend(key,"BO3 Replay - Return to live",play)
  o.timer_add(bridge,200)
  local a=o.obs_data_get_array(settings,key)
  if not o.obs_data_has_user_value(settings,key) then
    o.obs_data_array_release(a)
    local d=o.obs_data_create_from_json('{"keys":[{"key":"OBS_KEY_F9"}]}')
    a=o.obs_data_get_array(d,"keys")
    o.obs_data_release(d)
  end
  o.obs_hotkey_load(hotkey,a)
  o.obs_data_array_release(a)
end
function script_save(settings)
  local a=o.obs_hotkey_save(hotkey)
  o.obs_data_set_array(settings,key,a)
  o.obs_data_array_release(a)
end
function script_unload()
  o.timer_remove(start_buffer)
  o.timer_remove(bridge)
  if active then back() end
end
