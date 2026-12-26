# Changelog

## 0.2.0

- An answer in which a field is missing or has changed is printed as JSON, with one line on standard error and exit code 0. Version 0.1.0 stopped with an error there. An answer with a new field prints as before. `vitamine login` and `vitamine import <path>` stop only when they cannot read a field they need.
- When the service takes the file of an import but `vitamine` cannot read the reply, `vitamine import <path>` says that it sent the file. Start the same command again: it sends the file only when it has not arrived.
- A frequency can be null in more places, and the description of each field says where. Two places are new: at the other size of a bet, in `vitamine hand get` and `vitamine hand analyze`, and in the group rows of `vitamine strategy get`. A null means that the solution never or almost never gets to that decision with that hand, or with any hand of the group.
- `vitamine commands --json` describes the newer fields: the recommended play before the flop, how a loss is counted before the flop and on the flop and the turn, how exact each value is, and what a group of decisions before the flop loses above the solution's own play.
- `vitamine help records` says that a record is kept until the data is erased.

## 0.1.0

The first public version.

- Import PokerStars and GGPoker hand histories: a file, a zip file or a folder.
- Ask every question of the Vitamine API from a terminal or a script: your decisions, one hand, the strategy of a spot, ranges, equity and ICM.
- Store your API key with `vitamine login`, in a file only your user can read.
