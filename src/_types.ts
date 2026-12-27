import type * as Result from "effect/Result";

import type * as Errors from "./errors";

/** `true` for a constant, `false` for `string` and for a template with an unknown part. */
type IsConstant<Text extends string> = Record<never, never> extends Record<Text, 1> ? false : true;

/** A single simple filename promises its suffix. */
export type FoundPath<Name extends string> = [Name] extends [Single<Name>]
  ? IsConstant<Name> extends true
    ? Name extends "." | ".." | `${string}${"/" | "\\"}${string}`
      ? string
      : `${string}${Name}`
    : string
  : string;

/** The format that a file name stands for. Only the content tells `Json` from `Jsonc`. */
export type FormatOf<Path extends string> = Path extends `${string}.json5`
  ? "Json5"
  : Path extends `${string}.yaml` | `${string}.yml`
    ? "Yaml"
    : Path extends `${string}.json`
      ? "Json"
      : Errors.DocumentFormat;

type Single<Key, All = Key> = Key extends All ? ([All] extends [Key] ? Key : never) : never;

/** Only a single literal name can be guaranteed to exist in the result. */
export type AddedDependency<Name extends string, Range extends string> = [Single<Name>] extends [
  never,
]
  ? Record<string, string>
  : IsConstant<Name> extends true
    ? Record<Name, Range>
    : Record<string, string>;

export type RequiredFields<Options> = [Options] extends [
  { readonly require: infer Keys extends readonly string[] },
]
  ? CertainFields<Keys>
  : never;

export type AddedDependencyMetadata<Name extends string> = [Name] extends [Single<Name>]
  ? IsConstant<Name> extends true
    ? Readonly<Record<Name, { readonly optional: true }>>
    : object
  : object;

type Indices<Keys extends readonly string[]> = Extract<keyof Keys, `${number}`>;

type CertainFields<Keys extends readonly string[]> = {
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

type GitKeyBudget<
  Text extends string,
  Steps extends readonly 0[] = [],
> = Text extends `${infer _A}${infer _B}${infer _C}${infer _D}${infer Rest}`
  ? Steps["length"] extends 150
    ? false
    : GitKeyBudget<Rest, [...Steps, 0]>
  : true;

/** How a git config key can fail: never for a valid constant, always for a wrong one. */
export type GitKeyResult<Key extends string, Value, Error = never> = Key extends string
  ? IsConstant<Key> extends true
    ? GitKeyBudget<Key> extends true
      ? IsGitKey<Key> extends true
        ? Result.Result<Value, Error>
        : Result.Result<never, Errors.InvalidGitKey>
      : Result.Result<Value, Error | Errors.InvalidGitKey>
    : Result.Result<Value, Error | Errors.InvalidGitKey>
  : never;

// Compiler choices across TypeScript 5 to 7, including deprecated spellings.
interface CompilerChoices {
  readonly target:
    | "es3"
    | "es5"
    | "es6"
    | "es2015"
    | "es2016"
    | "es2017"
    | "es2018"
    | "es2019"
    | "es2020"
    | "es2021"
    | "es2022"
    | "es2023"
    | "es2024"
    | "es2025"
    | "es2026"
    | "esnext";
  readonly module:
    | "none"
    | "amd"
    | "umd"
    | "system"
    | "commonjs"
    | "es6"
    | "es2015"
    | "es2020"
    | "es2022"
    | "esnext"
    | "node16"
    | "node18"
    | "node20"
    | "nodenext"
    | "preserve";
  readonly moduleResolution: "classic" | "node" | "node10" | "node16" | "nodenext" | "bundler";
  readonly moduleDetection: "auto" | "legacy" | "force";
  readonly jsx: "preserve" | "react-native" | "react-jsx" | "react-jsxdev" | "react";
  readonly newLine: "crlf" | "lf";
  readonly ignoreDeprecations: "5.0" | "6.0";
  readonly lib:
    | "es5"
    | "es6"
    | "es2015"
    | "es7"
    | "es2016"
    | "es2017"
    | "es2018"
    | "es2019"
    | "es2020"
    | "es2021"
    | "es2022"
    | "es2023"
    | "es2024"
    | "es2025"
    | "es2026"
    | "esnext"
    | "dom"
    | "dom.iterable"
    | "dom.asynciterable"
    | "webworker"
    | "webworker.importscripts"
    | "webworker.iterable"
    | "webworker.asynciterable"
    | "scripthost"
    | "es2015.core"
    | "es2015.collection"
    | "es2015.generator"
    | "es2015.iterable"
    | "es2015.promise"
    | "es2015.proxy"
    | "es2015.reflect"
    | "es2015.symbol"
    | "es2015.symbol.wellknown"
    | "es2016.array.include"
    | "es2016.intl"
    | "es2017.arraybuffer"
    | "es2017.date"
    | "es2017.object"
    | "es2017.sharedmemory"
    | "es2017.string"
    | "es2017.intl"
    | "es2017.typedarrays"
    | "es2018.asyncgenerator"
    | "es2018.asynciterable"
    | "es2018.intl"
    | "es2018.promise"
    | "es2018.regexp"
    | "es2019.array"
    | "es2019.object"
    | "es2019.string"
    | "es2019.symbol"
    | "es2019.intl"
    | "es2020.bigint"
    | "es2020.date"
    | "es2020.promise"
    | "es2020.sharedmemory"
    | "es2020.string"
    | "es2020.symbol.wellknown"
    | "es2020.intl"
    | "es2020.number"
    | "es2021.promise"
    | "es2021.string"
    | "es2021.weakref"
    | "es2021.intl"
    | "es2022.array"
    | "es2022.error"
    | "es2022.intl"
    | "es2022.object"
    | "es2022.string"
    | "es2022.regexp"
    | "es2023.array"
    | "es2023.collection"
    | "es2023.intl"
    | "es2024.arraybuffer"
    | "es2024.collection"
    | "es2024.object"
    | "es2024.promise"
    | "es2024.regexp"
    | "es2024.sharedmemory"
    | "es2024.string"
    | "es2025.collection"
    | "es2025.float16"
    | "es2025.intl"
    | "es2025.iterator"
    | "es2025.promise"
    | "es2025.regexp"
    | "es2026.array"
    | "es2026.collection"
    | "es2026.error"
    | "es2026.iterator"
    | "es2026.json"
    | "es2026.math"
    | "es2026.typedarrays"
    | "esnext.asynciterable"
    | "esnext.symbol"
    | "esnext.bigint"
    | "esnext.weakref"
    | "esnext.object"
    | "esnext.regexp"
    | "esnext.string"
    | "esnext.float16"
    | "esnext.array"
    | "esnext.collection"
    | "esnext.error"
    | "esnext.typedarrays"
    | "esnext.iterator"
    | "esnext.promise"
    | "esnext.date"
    | "esnext.decorators"
    | "esnext.disposable"
    | "esnext.intl"
    | "esnext.modulesource"
    | "esnext.sharedmemory"
    | "esnext.temporal"
    | "decorators"
    | "decorators.legacy"
    | "es2022.sharedmemory";
}

type CheckedChoice<Value, Choice extends string> = Value extends string
  ? string extends Value
    ? Value
    : Lowercase<Value> extends Choice
      ? Value
      : never
  : Value;

type CheckedLib<Value> = Value extends readonly string[]
  ? { readonly [Index in keyof Value]: CheckedChoice<Value[Index], CompilerChoices["lib"]> }
  : Value;

type CheckedCompilerOptions<Options> = {
  readonly [Key in keyof Options]: Key extends "lib"
    ? CheckedLib<Options[Key]>
    : Key extends keyof CompilerChoices
      ? CheckedChoice<Options[Key], CompilerChoices[Key]>
      : Options[Key];
};

/** Applies the compiler's known choices to authored strings while accepting values read from a file. */
export type CheckedTsconfig<Value> = {
  readonly [Key in keyof Value]: Key extends "compilerOptions"
    ? CheckedCompilerOptions<Value[Key]>
    : Value[Key];
};

export type CatalogRangeResult<Range extends string> =
  IsConstant<Range> extends true
    ? Range extends `catalog:${string}`
      ? Result.Result<string, Errors.MissingCatalogEntry>
      : Result.Result<Range>
    : Result.Result<string, Errors.MissingCatalogEntry>;

interface NextDigit {
  "0": "1";
  "1": "2";
  "2": "3";
  "3": "4";
  "4": "5";
  "5": "6";
  "6": "7";
  "7": "8";
  "8": "9";
  "9": "0";
}

type ReverseDigits<
  Text extends string,
  Reversed extends string = "",
> = Text extends `${infer First extends Digit}${infer Rest}`
  ? ReverseDigits<Rest, `${First}${Reversed}`>
  : Reversed;

type Carry<Reversed extends string> = Reversed extends `${infer Head extends Digit}${infer Rest}`
  ? Head extends "9"
    ? `0${Carry<Rest>}`
    : `${NextDigit[Head]}${Rest}`
  : "1";

type Increment<Text extends string> = ReverseDigits<Carry<ReverseDigits<Text>>>;

type StableVersion = `${number}.${number}.${number}`;

type BumpedStable<
  Text extends string,
  Release extends string,
> = Text extends `${infer Major}.${infer Minor}.${infer Patch}`
  ? HasOnly<Major, Digit> extends true
    ? HasOnly<Minor, Digit> extends true
      ? HasOnly<Patch, Digit> extends true
        ? BumpedComponents<Major, Minor, Patch, Release>
        : never
      : never
    : never
  : never;

type BumpedComponents<
  Major extends string,
  Minor extends string,
  Patch extends string,
  Release extends string,
> = Release extends "Major"
  ? `${Increment<Major>}.0.0`
  : Release extends "Minor"
    ? `${Major}.${Increment<Minor>}.0`
    : `${Major}.${Minor}.${Increment<Patch>}`;

type ExactBump<Text, Release extends string> = [Release] extends [Single<Release>]
  ? [Release] extends ["Major" | "Minor" | "Patch"]
    ? [Text] extends [StableVersion]
      ? [Text] extends [Single<Text>]
        ? IsConstant<Extract<Text, string>> extends true
          ? BumpedStable<Extract<Text, string>, Release>
          : never
        : never
      : never
    : never
  : never;

export type BumpedVersion<Text, Release extends string> = [ExactBump<Text, Release>] extends [never]
  ? import("./package-json").Version
  : ExactBump<Text, Release>;
