# Keep the Cadence squares below the 24px target size

A Feed's Cadence draws 26 weeks as 9px squares, 3px apart (2px below 760px), and each day with Feed Items is a button that brings that day into view. WCAG 2.5.8 asks for 24×24px targets or 24px of clearance around each, and these meet neither: 26 columns of 24px need 624px, wider than the main columns on a laptop and twice a 320px phone.

The squares keep their size under 2.5.8's equivalent-control exception. Every day a square can bring into view is also reached from the Feed screen's own list: its Feed Items are grouped by day below the Cadence, and Show older days, a full-size action, loads the days not yet shown. The squares are a shortcut over that list, not the only way to it.

What this accepts: on a phone a tap can land on the neighbouring day. The cost is one wrong jump, undone by scrolling, and it buys a Cadence that fits 26 weeks at every width. If a later design makes the jump the only way to a day, this decision no longer holds and the squares need a larger target.
