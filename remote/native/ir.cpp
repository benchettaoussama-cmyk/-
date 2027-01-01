// واجهة صغيرة فوق مكتبة IRremoteESP8266: حالة مكيف -> نبضات جاهزة للإرسال من الهاتف
#include <emscripten/emscripten.h>
#include <string.h>
#include "IRsend_test.h"
#include "IRac.h"
#include "IRutils.h"
#include "ir_Kelon.h"

Capture ircap;
extern "C" {

static int32_t buf[2][16];
EMSCRIPTEN_KEEPALIVE int32_t* stateBuf(int i) { return buf[i]; }

static stdAc::state_t unpack(const int32_t* s) {
  stdAc::state_t st;
  st.protocol = static_cast<decode_type_t>(s[0]);
  st.model = s[1];
  st.power = s[2];
  st.mode = static_cast<stdAc::opmode_t>(s[3]);
  st.degrees = s[4] / 10.0f;
  st.fanspeed = static_cast<stdAc::fanspeed_t>(s[5]);
  st.swingv = static_cast<stdAc::swingv_t>(s[6]);
  st.swingh = static_cast<stdAc::swingh_t>(s[7]);
  st.turbo = s[8];
  st.econo = s[9];
  st.light = s[10];
  st.quiet = s[11];
  st.beep = true;
  return st;
}

// يرسل الحالة 0 باعتبار أن الجهاز كان على الحالة 1. يعيد عدد النبضات أو صفراً
EMSCRIPTEN_KEEPALIVE int acSend() {
  ircap.reset();
  stdAc::state_t next = unpack(buf[0]), prev = unpack(buf[1]);
  const bool flip = next.power != prev.power;
  const bool swing = (next.swingv == stdAc::swingv_t::kOff) != (prev.swingv == stdAc::swingv_t::kOff);
  // نوعا Kelon/Hisense يُرسلان مباشرة: الواجهة العامة تعيد وضع KELON إلى التدفئة، ولا تدعم KELON168
  if (next.protocol == KELON) {
    IRKelonAc k(0);
    k.begin();
    k.setMode(IRKelonAc::convertMode(next.mode));
    k.setFan(IRKelonAc::convertFan(next.fanspeed));
    if (next.turbo) k.setSupercool(true);
    else if (next.mode == stdAc::opmode_t::kCool || next.mode == stdAc::opmode_t::kHeat) k.setTemp(next.degrees);
    k.setTogglePower(flip);
    k.setToggleSwingVertical(swing);
    k.send();
    return ircap.t.size();
  }
  if (next.protocol == KELON168) {
    IRKelon168Ac k(0);
    k.begin();
    k.setMode(IRKelon168Ac::convertMode(next.mode));
    k.setFan(IRKelon168Ac::convertFan(next.fanspeed));
    k.setSwing(next.swingv != stdAc::swingv_t::kOff);
    k.setTemp(next.degrees);
    if (flip) k.setPower(next.power);
    k.send();
    return ircap.t.size();
  }
  IRac ac(0);
  if (!ac.sendAc(next, &prev)) return 0;
  return ircap.t.size();
}
EMSCRIPTEN_KEEPALIVE int32_t* pulses() { return ircap.t.data(); }
EMSCRIPTEN_KEEPALIVE int freq() { return ircap.freq; }
EMSCRIPTEN_KEEPALIVE int lastType() { return kLastDecodeType; }
EMSCRIPTEN_KEEPALIVE int supported(int p) { return IRac::isProtocolSupported(static_cast<decode_type_t>(p)); }
static std::string text;
EMSCRIPTEN_KEEPALIVE const char* name(int p) { text = typeToString(static_cast<decode_type_t>(p)); return text.c_str(); }

#ifdef DECODER
// للاختبارات فقط: يقرأ النبضات كما يقرؤها جهاز الاستقبال
static uint16_t raw[4096];
static int32_t in[4096];
EMSCRIPTEN_KEEPALIVE int32_t* inputBuf() { return in; }
EMSCRIPTEN_KEEPALIVE const char* decode(int n) {
  static IRrecv rx(4);
  static decode_results r;
  r.decode_type = UNKNOWN; r.bits = 0; r.overflow = false; r.repeat = false;
  r.address = r.command = 0; r.value = 0;
  raw[0] = 0;
  for (int i = 0; i < n; i++) raw[i + 1] = (in[i] / kRawTick) > 65535 ? 65535 : in[i] / kRawTick;
  r.rawbuf = raw; r.rawlen = n + 1;
  if (!rx.decode(&r)) { text = "none"; return text.c_str(); }
  text = typeToString(r.decode_type) + "|" + uint64ToString(r.bits) + "|" + uint64ToString(r.value, 16) +
         "|" + uint64ToString(r.address, 16) + "|" + uint64ToString(r.command, 16);
  stdAc::state_t st;
  if (IRAcUtils::decodeToState(&r, &st, nullptr))
    text += "|" + std::to_string(st.power) + "|" + std::to_string((int)st.mode) + "|" + std::to_string(st.degrees);
  return text.c_str();
}
#endif
}
