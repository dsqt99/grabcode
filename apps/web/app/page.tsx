import Link from 'next/link';
import ComparisonTable from '../components/ComparisonTable';
import HomeStage from '../components/home/HomeStage';
import Navbar from '../components/Navbar';
import TemplateShowcase from '../components/TemplateShowcase';
import { BRAND } from '@grabcode/contracts';


/** "Tiền của bạn đi đâu?": only policies the product already enforces (redesign-web-home §1.4). */
const MONEY_STEPS = [
  { icon: 'request_quote', title: `${BRAND.name} báo giá chốt`, text: 'Bạn xem giá trước, chưa phải trả gì.' },
  { icon: 'qr_code_2', title: 'Bạn chuyển khoản VietQR', text: `Tiền vào ${BRAND.name} giữ, chưa trả cho freelancer.` },
  { icon: 'task_alt', title: 'Duyệt từng mốc', text: 'Mỗi mốc bạn duyệt, phần tiền của mốc đó mới được trả.' },
  { icon: 'verified', title: 'Nghiệm thu cả đơn', text: 'Tiền mốc cuối chỉ trả khi bạn nghiệm thu.' },
];

const MONEY_CASES = [
  { when: 'Chưa ưng mốc nào', then: 'Yêu cầu sửa, freelancer làm lại.' },
  { when: 'Không thống nhất', then: `Mở tranh chấp, tiền còn giữ bị tạm khoá tới khi ${BRAND.name} xử lý.` },
  { when: 'Không ai nhận đơn trong 24 giờ', then: `Đơn tự huỷ, ${BRAND.name} hoàn tiền vào tài khoản bạn khai báo.` },
];

export default function Page() {
  return (
    <>
      <Navbar />
      <main>
        {/* HON-67: the home page turns what the customer says into their product; what used to be the hero, the promise
            cards and the "how it works" strip lives inside it. Everything below keeps its content on the night background. */}
        <HomeStage />

        <div className="night">
        <section id="money" aria-labelledby="money-title" className="scroll-mt-20 border-y border-stone-200">
          <div className="mx-auto max-w-7xl px-4 py-12 md:px-8 md:py-16">
            <h2 id="money-title" className="font-display text-2xl font-extrabold text-stone-900 md:text-3xl">Tiền của bạn đi đâu?</h2>
            <ol className="mt-6 grid gap-0 md:grid-cols-4 md:gap-6">
              {MONEY_STEPS.map((s, i) => (
                <li key={s.title} className="relative flex gap-4 pb-6 md:flex-col md:gap-3 md:pb-0">
                  {/* connector: vertical on mobile, horizontal on desktop */}
                  {i < MONEY_STEPS.length - 1 && (
                    <span className="absolute left-4 top-8 h-[calc(100%-2rem)] w-px bg-stone-200 md:left-8 md:top-4 md:h-px md:w-[calc(100%-1rem)]" aria-hidden />
                  )}
                  <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink font-display text-sm font-bold text-white">{i + 1}</span>
                  <div>
                    <p className="flex items-center gap-2 font-display font-bold text-stone-900">
                      <span className="material-symbols-outlined text-[20px]! text-brand-700" aria-hidden>{s.icon}</span>
                      {s.title}
                    </p>
                    <p className="mt-1 text-sm text-stone-600">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <ul className="mt-8 grid gap-3 md:grid-cols-3">
              {MONEY_CASES.map((c) => (
                <li key={c.when} className="rounded-xl bg-stone-50 p-4 text-sm text-stone-700">
                  <span className="font-display font-bold text-stone-900">Nếu {c.when.charAt(0).toLowerCase() + c.when.slice(1)}</span>
                  <span aria-hidden> → </span>
                  <span className="sr-only">: </span>
                  {c.then}
                </li>
              ))}
            </ul>
            <Link href="/chinh-sach-hoan-tien" className="mt-4 inline-flex min-h-[44px] items-center font-semibold text-brand-800 underline">
              Đọc Chính sách hoàn tiền
            </Link>
          </div>
        </section>

        <TemplateShowcase />
        <ComparisonTable />
        </div>
      </main>
    </>
  );
}
