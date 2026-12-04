---- MODULE DocumentWriter ----
EXTENDS Integers, Sequences, FiniteSets

CONSTANT Bug
ASSUME Bug \in {"none", "writeDespiteDisk", "dropIntent", "applyTwice", "staleRewrite"}

Digests == {"d0", "d1"}
Edit == "edit"

VARIABLES status, digest, base, disk, intents, mine, bytes, writes

vars == <<status, digest, base, disk, intents, mine, bytes, writes>>

MaxWrites == 2

Init ==
  /\ status = "clean"
  /\ digest = "d0"
  /\ base = "d0"
  /\ disk = "d0"
  /\ intents = <<>>
  /\ mine = <<>>
  /\ bytes = ""
  /\ writes = <<>>

Intent ==
  \/ /\ status = "clean"
     /\ writes = <<>>
     /\ status' = "editing"
     /\ base' = digest
     /\ intents' = <<Edit>>
     /\ UNCHANGED <<digest, disk, mine, bytes, writes>>
  \/ /\ status = "editing"
     /\ intents = <<>>
     /\ intents' = <<Edit>>
     /\ UNCHANGED <<status, digest, base, disk, mine, bytes, writes>>
  \/ /\ status = "conflict"
     /\ mine = <<>>
     /\ mine' = <<Edit>>
     /\ UNCHANGED <<status, digest, base, disk, intents, bytes, writes>>
  \/ /\ status \in {"writing", "failed"}
     /\ UNCHANGED vars

DiskChanged ==
  \E next \in Digests :
    \/ /\ status = "clean"
       /\ digest' = next
       /\ disk' = next
       /\ UNCHANGED <<status, base, intents, mine, bytes, writes>>
    \/ /\ status = "editing"
       /\ next = base
       /\ UNCHANGED vars
    \/ /\ status = "editing"
       /\ next # base
       /\ status' = "conflict"
       /\ disk' = next
       /\ mine' = intents
       /\ intents' = <<>>
       /\ UNCHANGED <<digest, base, bytes, writes>>
    \/ /\ status = "conflict"
       /\ disk' = next
       /\ UNCHANGED <<status, digest, base, intents, mine, bytes, writes>>
    \/ /\ status \in {"writing", "failed"}
       /\ UNCHANGED vars

StartWrite ==
  /\ status = "editing"
  /\ intents = <<Edit>>
  /\ disk = base
  /\ Len(writes) < MaxWrites
  /\ writes' = Append(writes, [
       bytes |-> Edit,
       base |-> base,
       disk |-> disk,
       intents |-> {Edit}
     ])
  /\ bytes' = Edit
  /\ status' = "writing"
  /\ intents' = <<>>
  /\ UNCHANGED <<digest, base, disk, mine>>

WriteOk ==
  /\ status = "writing"
  /\ status' = "clean"
  /\ digest' = IF base = "d0" THEN "d1" ELSE "d0"
  /\ disk' = digest'
  /\ bytes' = ""
  /\ UNCHANGED <<base, intents, mine, writes>>

WriteFailed ==
  /\ status = "writing"
  /\ status' = "failed"
  /\ UNCHANGED <<digest, base, disk, intents, mine, bytes, writes>>

Resolve ==
  \/ /\ status = "conflict"
     /\ status' = "editing"
     /\ base' = disk
     /\ intents' = mine
     /\ mine' = <<>>
     /\ UNCHANGED <<digest, disk, bytes, writes>>
  \/ /\ status = "failed"
     /\ status' = "writing"
     /\ UNCHANGED <<digest, base, disk, intents, mine, bytes, writes>>

WriteDespiteDisk ==
  /\ Bug = "writeDespiteDisk"
  /\ status = "conflict"
  /\ disk # base
  /\ mine = <<Edit>>
  /\ Len(writes) < MaxWrites
  /\ writes' = Append(writes, [
       bytes |-> Edit,
       base |-> base,
       disk |-> disk,
       intents |-> {Edit}
     ])
  /\ bytes' = Edit
  /\ status' = "writing"
  /\ intents' = <<>>
  /\ mine' = <<>>
  /\ UNCHANGED <<digest, base, disk>>

DropIntent ==
  /\ Bug = "dropIntent"
  /\ status = "editing"
  /\ intents = <<Edit>>
  /\ intents' = <<>>
  /\ UNCHANGED <<status, digest, base, disk, mine, bytes, writes>>

ApplyTwice ==
  /\ Bug = "applyTwice"
  /\ status = "clean"
  /\ Len(writes) < MaxWrites
  /\ \E i \in DOMAIN writes : Edit \in writes[i].intents
  /\ writes' = Append(writes, [
       bytes |-> "again",
       base |-> digest,
       disk |-> disk,
       intents |-> {Edit}
     ])
  /\ UNCHANGED <<status, digest, base, disk, intents, mine, bytes>>

StaleRewrite ==
  /\ Bug = "staleRewrite"
  /\ status = "clean"
  /\ Len(writes) >= 1
  /\ Len(writes) < MaxWrites
  /\ disk = digest
  /\ LET prior == writes[Len(writes)] IN
       writes' = Append(writes, [
         bytes |-> prior.bytes,
         base |-> digest,
         disk |-> disk,
         intents |-> {}
       ])
  /\ UNCHANGED <<status, digest, base, disk, intents, mine, bytes>>

Next ==
  \/ Intent
  \/ DiskChanged
  \/ StartWrite
  \/ WriteOk
  \/ WriteFailed
  \/ Resolve
  \/ WriteDespiteDisk
  \/ DropIntent
  \/ ApplyTwice
  \/ StaleRewrite

Spec == Init /\ [][Next]_vars

NoLostUpdate ==
  \A i \in DOMAIN writes : writes[i].disk = writes[i].base

EveryIntentOneOutcome ==
  /\ status = "editing" => intents = <<Edit>>
  /\ status = "conflict" => mine = <<Edit>>
  /\ Cardinality({i \in DOMAIN writes : Edit \in writes[i].intents}) <= 1

NoStaleRewrite ==
  \A i, j \in DOMAIN writes : i # j => writes[i].bytes # writes[j].bytes

====
