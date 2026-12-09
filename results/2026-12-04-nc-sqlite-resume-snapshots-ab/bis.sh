#!/bin/bash
set -u
cd ~/ndb
export PATH="$HOME/.cargo/bin:$PATH"
mapfile -t S <<'EOF'
77b766533f0d184b7ac5e5d3a5c3c884cb4471ec
427cf8eeb44cc0df17bdd16f6a9ed22306bd2414
637812f189ba0379b6fe751965548ad1a23af673
c696461a95e6f156ba32347e8b5023776e1fcbdd
a5d1ea8da64ba88033d38e0da4216873ad8a17e9
7bbb7d85483856ff88c1c636bb707ed6f115efde
4fd6a09942c6d5c906c855f6989467f683b10cc6
20de724b1ecd6a3d23c93d034ecb60afa54538c9
3f69d12a1367948bd4d8b10c1964de987f02355f
6cc7bbc61de99e45b627881c8cca6289b771fe8e
98f97028de38732d08c0bb53b18424d149876a2a
c43917f1540ee6d4a0287084ecc54a7d2b4a9a0a
636264be81af22cbf3921f8bf9b18937d79f1a36
51e34170c7d5cd6167598bf6dba081e6f3122b08
d90bda0316d2cfd05128e18ed3280c1a3921a0e0
52ef9871a54aa4a1c7a0f2e5addf49bb7a14662d
e7f979b0f21e376820ca43845bcd3793a96f71c2
1bd2955598a0d14a29189e2187df7bde0d90687c
d1d861435759512e15e5fb5a15f3f831de59393e
c658b482a89634471f6613f7ffd7c1ff1f63010f
f01abba33616cc6c1499afd55dbb4bffbf45ca37
48fe02c80be839f799ad746648ffefd11bba3d5a
449d403ecd0fa914672adf66fa4445696c91b9f9
49f16044d80455182f147a61461cec125d956798
81e053afe76e8fb356da8e90b04c4f128d56c055
036b1c953f93384d7aea4be5486038eccbad28d2
e78e108a0a793c6ea384a94f20e266e00a57a25a
a25c776b12fcec73a247accb2b59c868ecd23290
ca3ddd3e7d913a1b24b7c09dc873a7214364c6e4
6407ec4a20c0fdebd1cdfccffd0c44e2852e4e7b
590a67a2a7f9d85d3caa6f789a740895103b02da
0712db15b1978666f6d8b0e92b8714fdcba31651
12d357de3ebadef3ae200d3fa832bee0abe3f0a1
7b7e1fc1c566d307de28e2839ade14e93122e5bd
cb4982f20ad285e9751a0d048decb9a0a8e8d748
8fccedaf55085d9276aaed4664ed2f5517b9965d
af61e2ac4c4fc5b34d5aaa37f0c9751d6b65f733
220411b1f8b28a08c34f46b8c7863b2a446b1dda
172b44d658fba8c5e38ed133eb0de6876ae0fa1c
d11f5ea4e4baa565d8f4f02346fb43319e05a012
283a4cf58e81366b7292c1aa5012a892d3adf9a9
1397e39ee7d1d7c8b3c93687b994e70c5d98d1a6
f9c03fac52dfbe14a969f4dc43e4ffd7add6663e
c3f717a5cc0f7cd11173746b71bbafca88f8bd2c
6dab446e03ce2a8f9cbd29fd096e345cc63ca21e
1085199e0b440b2625549f4b5d9a704b96c3ffb8
a027e0868db03f69764cf4a073d700cc7b059e66
9f9801c14ca24291da8c9fa68e2fe70f55cb264f
0c52e774bfffdc7332fe76e7b50d3c29a52ca8a2
18733b420c75c815a275ed9c38089604237fa52c
36fcf81a8b8523c2dd11cbcf6fae108e17707571
7617e60db10606f10363a27753b84404ba53b553
635da6990082dbc89750ba2252c3b73c304160a7
d04c0dec511ad9548f7e34febed0be506feea66f
3092a8f5b8fcebdb7f68c98878ec5400dc34044b
f8030af921756aaafb3e7a98d6ed045617990e9e
117de18229e6ad5aa390868fee19599adac25161
7991c273d1f8aa3e06db3f8b04b9ad2294119ac8
aebe40fee5049da8f4464b3f2ed11af5ef5b750e
be3071a601aa3df0657a57b0be909f3caeaebc39
4a4f1a4c2983054491d95363cd9ade72ed5152f4
5af63653871d39c34f85be4858ff06f646ddcea0
8de7692856561acea0f606187b8b43b316d43cbc
4911f0e1463796b4d80e56f1d6cb7c92d3ce8f87
e90000d034e6d2fdc29b7dc3233df7af6a335bbd
c040322f10d3fb5fc8cfdb9a31d5e3fe1b49bad4
9e9c3c04fae073c2ed00217d2cfb7cdfbc1a2ea1
907b4f4d59194fd416d65bd16d11aae22f5cb306
68b3181199d4c83aa3ea89bb86754522bb7b55c7
0c2d21f57a9e7e4825162e8feca0f509fcdc5e26
c3247cde3a678c7b92e7ad8eca8e41dac0065e19
87e13c99756404524bcb5661a29354cad7629d45
1a7c763e5854f3692294b8ae9611bcff7a24c858
4a4c293ec931a5732c2052364678353d49d27efd
c4a182aceb49eb3f39aa275f5ef5de7e74825c70
6194523adc989bc34b474cd4477bf689273a5b5c
df10359519883a919ae4d757a8752ae05ed52851
2582d9dc8f72e6e145ec4dec88a783d276e7dd5d
b02fb1ef9822be0c0bf2fa1720135f928136634d
EOF
# S[i] i=0..78; S[78]=b02 (bad). good=4d5 (index -1)
lo=-1; hi=$(( ${#S[@]} - 1 ))
mkdir -p ~/bis
while [ $((hi-lo)) -gt 1 ]; do
  mid=$(( (lo+hi)/2 )); sha=${S[$mid]}
  echo "[bis] $(date -u +%T) try $mid $sha"
  if ! NC_SHA=$sha ./nanocode-driver/build.sh > ~/bis/build-$mid.log 2>&1; then
    echo "[bis] build failed at $mid; trying $((mid+1))"; 
    # shift mid up until builds or hits hi
    ok=0; for m in $(seq $((mid+1)) $((hi-1))); do sha=${S[$m]}; if NC_SHA=$sha ./nanocode-driver/build.sh > ~/bis/build-$m.log 2>&1; then mid=$m; ok=1; break; fi; echo "[bis] build failed at $m"; done
    [ $ok = 1 ] || { echo "[bis] cannot build in ($lo,$hi)"; break; }
  fi
  rm -rf ~/bis/r-$mid
  ./bench.sh --no-setup --no-build --drivers nanocode-driver --arms nc-gatelog-sqlite-strict --turns 6400 --modes resume --repeats 1 --out ~/bis/r-$mid > ~/bis/r-$mid.log 2>&1
  v=$(python3 -c "import json,glob,statistics as s;x=[json.loads(l).get('resume_warm_ms') for f in glob.glob('$HOME/bis/r-$mid/**/*.jsonl',recursive=True) for l in open(f)];x=[a for a in x if a];print(round(s.median(x),1) if x else 'NA')")
  echo "[bis] $(date -u +%T) $mid ${S[$mid]} warm=$v"
  if [ "$v" = NA ]; then echo "[bis] no result"; break; fi
  if python3 -c "import sys;sys.exit(0 if $v<180 else 1)"; then lo=$mid; else hi=$mid; fi
done
echo "[bis] RESULT first-bad=$hi ${S[$hi]} last-good=$lo"
echo "[bis] BIS-DONE"

