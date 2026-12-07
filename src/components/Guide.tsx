import { Genes } from './Genes';

export function Guide() {
  return (
    <article className="guide">
      <section>
        <h2 className="eyebrow">Getting started</h2>
        <ol>
          <li>Add your clones on the <b>Calculator</b> tab. Type 6 letters per clone and press Enter, paste a whole list, or press <b>Scan Rust</b> to read them from the game.</li>
          <li>Optionally set a <b>Target</b>, for example <code>GGGYYY</code>. The order of the letters doesn't matter.</li>
          <li>Press <b>Calculate</b>. Open a result to see the planting recipe, step by step.</li>
          <li>When you breed a clone from a step, press <b>I bred it</b> so it is used in the next calculation.</li>
        </ol>
      </section>

      <section>
        <h2 className="eyebrow">Scanning from Rust</h2>
        <ol>
          <li>Press <b>Scan Rust</b> and share the <b>Rust window</b> (or the whole screen).</li>
          <li>In Rust, click seeds or clones in your inventory or a box, or look at planted plants. Each one is added within a second, and ones you already have are skipped.</li>
          <li>It works at any resolution and UI scale, and finds the gene tiles anywhere on screen. Windows HDR changes colours, so turn it off if nothing is found.</li>
          <li>Chrome or Edge work best: they keep scanning at full speed while you're in the game. Firefox slows down to about one read a second.</li>
        </ol>
      </section>

      <section>
        <h2 className="eyebrow">How crossbreeding works</h2>
        <p>
          Every plant around a seedling adds weight to its gene in each of the 6 slots. Green genes
          {' '}<Genes genome="GYH" size="sm" />{' '}
          add 0.6, red genes
          {' '}<Genes genome="WX" size="sm" />{' '}
          add 1.0. The heaviest gene wins the slot, and ties are random between the tied genes.
          The seedling's own genes don't count.
        </p>
        <dl className="gene-key">
          <div><dt><Genes genome="G" size="sm" /></dt><dd>Growth: grows faster</dd></div>
          <div><dt><Genes genome="Y" size="sm" /></dt><dd>Yield: more harvest</dd></div>
          <div><dt><Genes genome="H" size="sm" /></dt><dd>Hardiness: tolerates poor conditions</dd></div>
          <div><dt><Genes genome="W" size="sm" /></dt><dd>Water: needs more water</dd></div>
          <div><dt><Genes genome="X" size="sm" /></dt><dd>Empty: does nothing</dd></div>
        </dl>
      </section>

      <section>
        <h2 className="eyebrow">Your data</h2>
        <p>Your clones and options are saved in this browser only. There is no server. Use <b>Share link</b> to send your list to a friend.</p>
      </section>
    </article>
  );
}
