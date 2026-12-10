import { Genes } from './Genes';

export function Guide() {
  return (
    <article className="guide">
      <section>
        <h2 className="eyebrow">Getting started</h2>
        <ol>
          <li>On the <b>Calculator</b> tab, press <b>Scan Rust</b> and click your clones and seeds in game to add them.</li>
          <li>Optionally set a <b>Target</b>, for example <code>GGGYYY</code>. The order of the letters doesn't matter.</li>
          <li>Press <b>Calculate</b>. Each result says how many <b>generations</b> it takes (rounds of growing you wait through) and how many <b>tries</b> to expect in all. Open one to see the recipe.</li>
          <li>Press <b>Pin as plan</b> on the result you want. It stays at the top as a checklist; tick each clone when you've bred it and it's added to your list.</li>
        </ol>
      </section>

      <section>
        <h2 className="eyebrow">Plant types</h2>
        <p>
          Rust only crossbreeds plants of the same kind, so each plant keeps its own clones: hemp, corn, each berry colour and so on.
          When you scan, the scanner reads the item name in game and switches to that plant by itself; the plant you're on is shown above the clone box.
          Calculations, share links and pinned plans all use that plant.
        </p>
      </section>

      <section>
        <h2 className="eyebrow">Seeds and copies</h2>
        <p>
          The recipe is grouped by generation. Everything in one generation only needs clones you already have by then, so plant it all
          at the same time. A try is one seedling grown in the target spot, with the plants from the diagram around it. Each planting says how many
          tries you may need to be 95% sure of a hit: at 50% per seedling that's 5, at 25% it's 11. Stop at the first one that comes out right.
          Do the tries one at a time (pull a wrong one and replant), or build the same layout several times. A plant can be the neighbour of
          more than one seedling, but each seedling must have exactly the neighbours shown.
          Neighbours aren't used up by crossbreeding, but a planting can need several copies of the same clone around it at once. <b>×N</b> on a clone
          is how many copies you have, and results tell you what to clone before you start. The scanner reads it from the stack you click
          (the number in the corner of the highlighted slot), so click the clone again after you split or plant some.
        </p>
      </section>

      <section>
        <h2 className="eyebrow">Scanning from Rust</h2>
        <ol>
          <li>Press <b>Scan Rust</b> and share the <b>Rust window</b> (or the whole screen).</li>
          <li>In Rust, click seeds or clones in your inventory or a box, or look at planted plants. Each one is added within a second, and ones you already have are skipped.</li>
          <li>Clicked seeds and clones are sorted by plant: the scanner reads the name above the genes, such as <i>Red Berry Clone</i>, and switches to that plant. This needs the game in English. When there is no name to read, clones go to the plant you're on.</li>
          <li>It works at any resolution and UI scale, and finds the gene tiles anywhere on screen. Windows HDR changes colours, so turn it off if nothing is found.</li>
          <li>Chrome or Edge work best: they keep scanning at full speed while you're in the game. Firefox slows down to about one read a second.</li>
          <li>In Chrome or Edge, press <b>Pop out</b> to move the scanner into a small window that stays on top of Rust. It shows each clone as it's added and what your plan has you breed next. Run Rust in windowed or borderless mode so the window can stay visible.</li>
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
        <p>
          Each planting in a recipe is drawn as a planter, with the seedling in the middle and each plant's genes on a sign in front of it.
          Under it, every slot shows the weight each gene gets. Point at a slot to watch each plant's gene arc into the seedling, or press play
          to see all six decided in turn and the seedling grow. Point at a clone in the list to see where it goes, and drag the planter to turn it.
          Spots ringed with stones and marked <i>keep empty</i> must stay empty, because any plant there would join the cross.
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
        <p>Your clones and options are saved in this browser only. There is no server. Use <b>Share link</b> to send the clones of the plant you're on to a friend.</p>
      </section>
    </article>
  );
}
