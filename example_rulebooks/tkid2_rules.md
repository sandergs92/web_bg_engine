# The King is Dead (second edition) rules, restated for implementation

Rules source for the The King is Dead sample. Workers read this file, not the PDF.

- **Source ID:** `tkid2-rulebook`, kind `rulebook`, title "The King is Dead, second edition: rules".
- **Version:** `2020-05-18` (creation date of `TKID2_rulebook.pdf`, 12 pages).
- **Citations:** `[p4]` is a PDF page. `[A#]` marks a rule the PDF leaves open; the choice is explained under "Ambiguities resolved".
- Every authored rule in the project JSON names the rule numbers it implements.

## The board: checked by the user

The PDF gives the regions and borders only as a picture (p3 and p5). The user compared this list with the picture on page 3 and confirmed all thirteen borders.

**Eight regions:** Moray, Strathclyde, Lancaster, Northumbria, Gwynedd, Warwick, Essex, Devon.

**Thirteen borders:**

| # | Region | Region |
| --- | --- | --- |
| 1 | Moray | Strathclyde |
| 2 | Strathclyde | Lancaster |
| 3 | Strathclyde | Northumbria |
| 4 | Lancaster | Northumbria |
| 5 | Lancaster | Gwynedd |
| 6 | Lancaster | Warwick |
| 7 | Northumbria | Warwick |
| 8 | Northumbria | Essex |
| 9 | Gwynedd | Warwick |
| 10 | Gwynedd | Devon |
| 11 | Warwick | Devon |
| 12 | Warwick | Essex |
| 13 | Devon | Essex |

**France** and the **supply** are areas of the board but not regions, and border nothing. Eight **numbered spaces**, 1 to 8, each hold one region card. [p3]

## 1. Goal and end

1.1 For 2, 3 or 4 players. Three factions fight over the regions: Scottish, Welsh, English. [p2]
1.2 The game ends at once with an **invasion** when the third instability disc is placed. [p7] [A1]
1.3 If all eight power struggles are resolved without an invasion, it ends with a **coronation**. [p7]

## 2. Pieces

2.1 54 followers, 18 per faction. [p2]
2.2 24 control discs, 8 per faction, and 3 instability discs. [p2]
2.3 4 negotiation discs, one per player. [p2, p4]
2.4 8 region cards, one per region. [p3]
2.5 Four identical sets of 8 action cards: Scottish Support, Welsh Support, English Support, Negotiate, Manoeuvre, Outmanoeuvre and 2 Assemble. [p3, p4]
2.6 12 different cunning action cards, for the advanced game only. [p3, p10]

## 3. Setup

3.1 With 2 players, first remove 2 followers of each faction from the game. [p4]
3.2 Place 2 Scottish followers in Moray, 2 Welsh in Gwynedd and 2 English in Essex. These are the home regions. [p4]
3.3 Mix the remaining followers. Each player gets 2 of them at random, face up in front of them: their **court**. [p4]
3.4 Fill every region at random to 4 followers. [p4]
3.5 All followers left over form the supply. The supply is open. [p4]
3.6 The control discs start in the supply and the instability discs in France. Each player gets one negotiation disc. [p4]
3.7 Shuffle the region cards and lay one face up at each numbered space. [p4]
3.8 Each player gets one set of 8 action cards as a hand. [p4]
3.9 The first seat takes the first turn. [p4] [A2]

## 4. Turns

4.1 Players take turns clockwise, which is seat order. On a turn a player takes an action or passes. [p6]
4.2 Passing gives up that turn only. The player may act again when their next turn comes. [p6]
4.3 A player with no card they may play passes. [A3]
4.4 When all players have passed one after another, a power struggle is resolved (section 6). Then the player after the last one to pass takes a turn, and the count of passes starts again. [p6] [A4]

## 5. Actions

5.1 To take an action a player plays one card from hand and carries out its effect. [p6]
5.2 The played card goes face up on top of the player's own discard pile. Everyone sees the top card of a pile. Its owner may look at the whole pile; nobody else may. [p6]
5.3 A played card is never used again, so a player takes at most 8 actions. [p6]
5.4 Right after every action the player **summons**: they take one follower from any region into their court. It may come from a region the action did not touch, never from the supply. [p6] [A5]
5.5 Followers are never placed in or moved into a **settled** region, which is a region with a control disc or an instability disc. [p6]
5.6 An effect is carried out in full if there is any way to do so. If there is none, it is carried out as far as possible. An action may be taken even if it does nothing, and the player still summons. [p6] [A6]

## 6. Power struggles

6.1 The contested region is the one on the face-up region card at the lowest-numbered space. [p6]
6.2 If one faction has more followers there than each other faction, it gets a control disc in that region and controls it. [p6]
6.3 If two or more factions tie for the most, or no follower is there, the region gets an instability disc instead. [p6]
6.4 All followers in the region go to the supply. [p6]
6.5 The region card is turned face down. [p6]

## 7. Invasion

7.1 A complete set is one follower of each faction in a court. The player with the most sets wins. [p7]
7.2 In a tie, the tied player who most recently played an action card wins. [p7] [A7]

## 8. Coronation

8.1 Rank the factions by the number of regions they control. [p7]
8.2 Between factions with the same number, the one that won a power struggle most recently ranks higher. [p7] [A8]
8.3 The player with the most followers of the first faction in their court wins. [p7]
8.4 In a tie, the tied player with the most followers of the second faction wins. [p7]
8.5 If still tied, the tied player who was first to play all their action cards wins. [p7] [A9]

## 9. Four players

9.1 Players sitting opposite each other are a team: the first and third seat, and the second and fourth. [p8]
9.2 Teammates do not show each other their hands. The ban on discussing tactics is not enforced. [p8]
9.3 The game is played as usual, each player with their own court. [p8]
9.4 In an invasion the courts of a team are counted together. The team with the most sets wins. In a tie, the team that most recently played an action card wins. [p8]
9.5 In a coronation courts are counted per player, as in section 8. The winner's teammate wins too. [p8]
9.6 For 8.5 the team counts that was first to have played all cards of both players. [p8] [A10]

## 10. The action cards

10.1 **Scottish Support, Welsh Support, English Support.** Place 2 followers of the card's faction from the supply into one region that borders a region this faction controls. While the faction's home region (3.2) is not settled, a region that borders the home region may be chosen as well. Both go to the same region. With fewer than 2 in the supply, place what is there. [p9] [A11]
10.2 **Assemble.** Place one follower of each faction from the supply, each into any region, the same or different ones. A faction without followers in the supply is skipped. [p9]
10.3 **Negotiate.** Swap the positions of two region cards, then put your negotiation disc on one of the two. Cards that are face down or carry a negotiation disc cannot be swapped. With fewer than two such cards the action has no effect. [p9] [A12]
10.4 **Manoeuvre.** Swap a follower in any region with a follower in any other region. Two of the same faction may be swapped, which changes nothing. If no swap is possible the action has no effect. [p9]
10.5 **Outmanoeuvre.** Swap one follower in a region with two followers in a bordering region. If this is possible nowhere, swap one follower with one in a bordering region. If that is impossible too, no effect. The same faction may be swapped. [p9]
10.6 **No undoing.** A Manoeuvre may not reverse another player's Manoeuvre, and an Outmanoeuvre may not reverse another player's Outmanoeuvre, unless another action was taken in between. [p9] [A13]

## 11. The advanced game

11.1 Each player gives up the three Support cards. Shuffle the 12 cunning cards and deal each player 3 in secret. The rest leave the game unseen. A hand still has 8 cards. [p4]
11.2 **Spy.** Carry out the action card on top of another player's discard pile, exactly as if you had played it. [p10] [A14]
11.3 **Ambush.** Place 2 Scottish followers from the supply into a region, or as many as there are. Then return one follower from that region to the supply; it may be one just placed. [p10]
11.4 **March.** Move 2 followers from one region to one bordering region. If that is possible nowhere, move 1. Otherwise no effect. [p10]
11.5 **Plot.** Cannot be played. When the winner is decided, its holder reveals it, and it counts as one follower of a faction they choose. In a coronation, a holder who is tied for followers of both the first and the second faction wins the game; this comes before 8.5. [p10] [A15]
11.6 **Aid.** Find the faction with the most followers in the supply; the player chooses in a tie. Place 2 of them in one region. [p10]
11.7 **Influence.** Swap 1 English follower in a region with 2 non-English followers in any other region. If possible nowhere, swap 1 with 1. Otherwise no effect. The two may differ in faction. [p10]
11.8 **Dispute.** Swap 1 Welsh follower with 1 non-Welsh follower in any other region. If impossible, no effect. [p10]
11.9 **Edict.** Swap 2 Scottish followers in a region with 2 non-Scottish followers in a bordering region. If possible nowhere, swap 1 with 2 or 2 with 1. If that is possible nowhere either, swap 1 with 1. Otherwise no effect. The two may differ in faction. [p10]
11.10 **Resist.** Place 2 non-Scottish followers from the supply into one region that 10.1 allows for the Scottish. They may differ in faction. [p11]
11.11 **Quell.** Choose a region that 10.1 allows for the Welsh. Return a Welsh follower from it to the supply, then place any 2 followers from the supply there. If no allowed region holds a Welsh follower, only place 2 in an allowed region. Without an allowed region, no effect. [p11] [A16]
11.12 **Muster.** The same as Quell for the Scottish. [p11] [A16]
11.13 **Suppress.** Choose a region that 10.1 allows for the English. Return an English follower from it to the supply, then another follower of any faction, then place any 1 follower from the supply there. If no allowed region holds an English follower, return any one follower and place one. If the allowed regions are empty, only place one. Without an allowed region, no effect. [p11] [A16]

## Ambiguities resolved

- **A1, invasion on the last struggle.** If the eighth struggle places the third instability disc, both endings apply. "Immediately" is read as putting the invasion first.
- **A2, first player.** The PDF picks whoever visited a castle most recently. The owner decides by seating that player first.
- **A3, nothing to play.** The PDF does not mention an empty hand. Passing is the only other option on a turn, so it is made automatically. The same holds when the only card left is Plot (11.5).
- **A4, who continues.** "The next player" is the one after the last to pass, which is also the first who passed in that sequence. Passes from before a struggle do not count for the next one; otherwise one more pass would trigger another struggle.
- **A5, nobody to summon.** If no region holds a follower, there is nothing to choose, and the player summons nobody.
- **A6, how strict "in full" is.** It is judged over the whole board, not per region: if any choice allows the full effect, only such choices are allowed. The texts of Manoeuvre, Outmanoeuvre and the cunning cards say exactly this ("at least one instance").
- **A7, nobody played a card.** If no tied player ever played an action card, nothing separates them, and they share the win.
- **A8, factions without a win.** Two factions with no region may rank equal, because neither won a struggle. This can only happen for second and third place. Then there is no second faction, 8.4 is skipped, and 8.5 decides.
- **A9, nobody played all cards.** If only some tied players have an empty hand, the first of those wins. If none has, they share the win. Plot does not count as a card left to play, because it cannot be played.
- **A10, tied teammates.** If all players still tied are on one team, that team wins and no further tiebreaker is needed.
- **A11, the home region.** While it is not settled, it extends the choice; it does not replace regions next to controlled ones. The home region itself may be chosen when it borders a controlled region. If no region qualifies, the action has no effect.
- **A12, negotiation discs.** A disc stays on its card for the rest of the game, also when the card is turned down. A player who has no disc left, possible only through Spy, swaps without placing one.
- **A13, what counts as undoing.** The swap is the exact reverse of the last action's swap: the same followers' factions, back between the same two regions. Passes and power struggles are not actions, so the ban survives them. A swap of the same faction changes nothing and has no reverse. If the only possible swap is forbidden, it counts as not possible, so the partial version or no effect applies.
- **A14, Spy on a Spy.** Copying a Spy would let the player choose again, so another Spy adds nothing and is not offered. If no other player shows a card that can be copied, the action has no effect. A copied card counts as that card, also for 10.6.
- **A15, Plot.** The factions' ranking is public before the holder chooses. It counts in both endings, because the text speaks of deciding the winner in general. For "tied" the follower from Plot is included. With four players the holder's team wins.
- **A16, returning and placing.** The returned follower is in the supply again and may be placed again. "In full" follows A6: a region where the return is possible must be chosen when there is one. For Suppress, regions with an English and another follower come first, then those with only an English one.

## Not enforced

- Talking about tactics (9.2). [p8]
