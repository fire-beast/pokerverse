export function Logo({ size = 'lg' }: { size?: 'sm' | 'lg' }) {
  const big = size === 'lg';
  return (
    <div className="flex flex-col items-center">
      <div className={`flex gap-1 ${big ? 'text-3xl' : 'text-base'}`}>
        <span>♠</span>
        <span className="text-rose-500">♥</span>
        <span className="text-rose-500">♦</span>
        <span>♣</span>
      </div>
      <h1
        className={`text-gold-gradient font-black tracking-tight drop-shadow-[0_0_25px_rgba(248,201,74,0.35)] ${
          big ? 'text-5xl sm:text-6xl' : 'text-2xl'
        }`}
      >
        PokerVerse
      </h1>
    </div>
  );
}
