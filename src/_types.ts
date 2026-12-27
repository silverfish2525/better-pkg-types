import type * as Result from "effect/Result";

import type * as Errors from "./errors";

/** `true` for a constant, `false` for `string` and for a template with an unknown part. */
type IsConstant<Text extends string> = Record<never, never> extends Record<Text, 1> ? false : true;

/** The path of a found file. A name with a `/` can have another separator on Windows. */
export type FoundPath<Name extends string> = Name extends `${string}/${string}`
  ? string
  : `${string}${Name}`;

/** The format that a file name stands for. Only the content tells `Json` from `Jsonc`. */
export type FormatOf<Path extends string> = Path extends `${string}.json5`
  ? "Json5"
  : Path extends `${string}.yaml` | `${string}.yml`
    ? "Yaml"
    : Path extends `${string}.json`
      ? "Json"
      : Errors.DocumentFormat;

type Single<Key, All = Key> = Key extends All ? ([All] extends [Key] ? Key : never) : never;

type Indices<Keys extends readonly string[]> = Extract<keyof Keys, `${number}`>;

export type CertainFields<Keys extends readonly string[]> = {
  [Index in Indices<Keys>]: Single<Keys[Index]>;
}[Indices<Keys>];

/** A value with some fields that are certainly there. */
export type WithRequired<Value, Key extends keyof Value> = Value & {
  readonly [Name in Key]-?: Exclude<Value[Name], undefined>;
};

type Letter =
  | "a"
  | "b"
  | "c"
  | "d"
  | "e"
  | "f"
  | "g"
  | "h"
  | "i"
  | "j"
  | "k"
  | "l"
  | "m"
  | "n"
  | "o"
  | "p"
  | "q"
  | "r"
  | "s"
  | "t"
  | "u"
  | "v"
  | "w"
  | "x"
  | "y"
  | "z";

type Digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";

/** `true` when each character of the text is in `Allowed`. */
type HasOnly<Text extends string, Allowed extends string> = Text extends ""
  ? true
  : Text extends `${infer Head}${infer Tail}`
    ? Head extends Allowed | Uppercase<Allowed>
      ? HasOnly<Tail, Allowed>
      : false
    : false;

type IsGitName<Name extends string> = Name extends `${infer Head}${infer Tail}`
  ? Head extends Letter | Uppercase<Letter>
    ? HasOnly<Tail, Digit | Letter | "-">
    : false
  : false;

type IsGitSection<Section extends string> = Section extends ""
  ? false
  : HasOnly<Section, Digit | Letter | "-">;

/** The part after the last dot. */
type LastPart<Text extends string> = Text extends `${string}.${infer Rest}` ? LastPart<Rest> : Text;

type IsGitKey<Key extends string> = Key extends `${infer Section}.${infer Rest}`
  ? IsGitSection<Section> extends true
    ? IsGitName<LastPart<Rest>> extends true
      ? Key extends `${string}${"\n" | "\0"}${string}`
        ? false
        : true
      : false
    : false
  : false;

/** How a git config key can fail: never for a valid constant, always for a wrong one. */
export type GitKeyResult<Key extends string, Value, Error = never> =
  IsConstant<Key> extends true
    ? Key extends string
      ? IsGitKey<Key> extends true
        ? Result.Result<Value, Error>
        : Result.Result<never, Errors.InvalidGitKey>
      : never
    : Result.Result<Value, Error | Errors.InvalidGitKey>;
