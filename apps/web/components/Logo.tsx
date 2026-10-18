export function Logo({ size = 'lg' }: { size?: 'sm' | 'lg' }) {
  const big = size === 'lg';
  return (
    <div className={`flex ${big ? 'flex-col items-center' : 'items-center gap-2'}`}>
      <div className={`flex ${big ? 'gap-1.5 text-3xl' : 'flex-col text-[10px] leading-[0.85]'}`}>
        {big ? (
          <>
            <span>♠</span>
            <span className="text-rose-500">♥</span>
            <span className="text-rose-500">♦</span>
            <span>♣</span>
          </>
        ) : (
          <>
            <span className="flex gap-px"><span>♠</span><span className="text-rose-500">♥</span></span>
            <span className="flex gap-px"><span className="text-rose-500">♦</span><span>♣</span></span>
          </>
        )}
      </div>
      <h1
        className={`text-gold-gradient font-display font-black tracking-wide drop-shadow-[0_0_25px_rgba(248,201,74,0.35)] ${
          big ? 'text-5xl sm:text-6xl' : 'text-xl sm:text-2xl'
        }`}
      >
        PokerVerse
      </h1>
    </div>
  );
}
