// بديل رأس الاختبار في المكتبة: يجمع نبضات كل إرسال في ذاكرة واحدة بدل تشغيل ديود حقيقي
#ifndef REMOTE_IRSEND_TEST_H_
#define REMOTE_IRSEND_TEST_H_
#include <stdint.h>
#include <string>
#include <vector>
#include "IRrecv.h"
#include "IRsend.h"
#include "IRtimer.h"

struct Capture {
  std::vector<int32_t> t;  // نبضة، فراغ، نبضة، فراغ ...
  int32_t freq = 38000;
  void reset() { t.clear(); freq = 38000; }
  void mark(uint32_t us) {
    if (t.size() & 1) t.back() += us; else t.push_back(us);
  }
  void space(uint32_t us) {
    if (t.empty()) return;  // لا معنى لفراغ قبل أول نبضة
    if (t.size() & 1) t.push_back(us); else t.back() += us;
  }
};
extern Capture ircap;

class IRsendTest : public IRsend {
 public:
  decode_results capture;  // تتوقعهما المكتبة في وضع الاختبار ولا نستعملهما
  void makeDecodeResult(uint16_t = 0) {}
  explicit IRsendTest(uint16_t x, bool i = false, bool j = true) : IRsend(x, i, j) {}
  uint16_t mark(uint16_t usec) {
    IRtimer::add(usec);
    if (usec) { ircap.freq = _freq_unittest; ircap.mark(usec); }
    return 0;
  }
  void space(uint32_t usec) { IRtimer::add(usec); if (usec) ircap.space(usec); }
};
#endif
