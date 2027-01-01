// v1 program files and v21–25 match pins were shipped with these literal
// identifiers. Keep them independent of UI spelling, locale and translation
// changes. User-chosen names never pass through these tables.
// The five retired practice samples can still be opened in the editor.
const programNames=new Map([
 ['My Program','내 구성'],['Quad Combination','쿼드 연결'],['Double Jumps','더블 연습'],
 ['Euler Combination','오일러 연결'],['SP Practice','쇼트 구성'],['Spin Variations','변형 스핀']
]);
const programKeys=new Map([...programNames].map(([key,name])=>[name,key]));
export const programKey=name=>programNames.has(name)?name:programKeys.get(name);
export const programWireName=key=>programNames.get(key)??key;

// Some saved selections embed a whole input route, including repeated moves.
export function savedDrillId(id){
 if(typeof id!=='string')return;
 return id.replaceAll('→↓↘+','→↘↓+').replaceAll(' 홀드',' Hold').replaceAll(' 해제',' Release');
}

// Successful jumps use their ISU codes. All other calls, including aborted
// takeoffs and composite spin names, need their original score-sheet labels.
const calls=new Map([
 ['Charlotte Spiral','샬럿 스파이럴'],['Scratch','스크래치'],['Sit Behind','싯 비하인드'],
 ['Attitude','애티튜드'],['Side Camel','사이드 카멜'],['Layover Camel','레이오버 카멜'],['Yuna','연아'],
 ['Broken Leg','브로큰 레그'],['Illusion','일루전'],['A-Frame','A프레임'],['Default','기본'],
 ['Raise Torso','상체 세우기'],['Low Glide','낮은 활주'],['Spiral','스파이럴'],['Backbend','후굴'],
 ['Forward Bend','전굴'],['Low Backbend','낮은 후굴'],['Fan Spiral','팬 스파이럴'],
 ['Side Bend','측굴'],['Hydroblading','하이드로블레이딩'],['Inside Eagle','인 이글'],
 ['Outside Eagle','아웃 이글'],['Ina Bauer L','이나바우어 L'],['Ina Bauer R','이나바우어 R'],
 ['Lunge L','런지 L'],['Lunge R','런지 R'],['Haircutter','헤어커터'],['Donut','도넛'],
 ['Biellmann Spiral','비엘만 스파이럴'],['Y Spiral','Y 스파이럴'],['I Spiral','I 스파이럴'],
 ['Catch-Foot Spiral','캐치풋 스파이럴'],['Layback Ina Bauer','레이백 이나바우어'],
 ['Step Sequence','스텝 시퀀스'],['Twizzle','트위즐'],['Three-Turn','쓰리턴'],['Bracket','브래킷'],
 ['Rocker','로커'],['Counter','카운터'],['Mohawk','모호크'],['Chassé','샤세'],
 ['Cross Roll','크로스 롤'],['Toe Step','토 스텝'],['Choctaw','촉토'],['Axel','악셀'],
 ['Toe Loop','토루프'],['Salchow','살코'],['Loop','루프'],['Flip','플립'],['Lutz','러츠'],
 ['Euler','오일러'],['Curved Step','곡선 스텝'],['Turning Rise','회전 자세 전환'],['Backflip','백플립'],
 ['Skating Turn','턴'],['Camel Spin with Change of Foot','체인지 풋 카멜 스핀'],
 ['Spin Combination with Change of Foot','체인지 풋 스핀 컴비네이션'],
 ['Spin Combination','스핀 컴비네이션'],['Charlotte','샬럿'],['Upright','업라이트'],['Sit','싯'],
 ['Camel','카멜'],['Layback','레이백'],['Pancake','팬케이크'],['Layback Sit','싯 후굴'],
 ['Side Leg Lift','옆들기'],['Sideways Lean','사이드웨이즈 리닝'],['Biellmann','비엘만'],['Y','Y'],
 ['I','I'],['Catch-Foot','캐치풋']
]);
export function wireLabel(label){
 const direct=calls.get(label);
 if(direct)return direct;
 if(label.startsWith('Flying '))return '플라잉 '+wireLabel(label.slice('Flying '.length));
 if(label.endsWith(' · Change of Foot'))return wireLabel(label.slice(0,-' · Change of Foot'.length))+' · 체인지 풋';
 if(label.endsWith(' Spin'))return wireLabel(label.slice(0,-' Spin'.length))+' 스핀';
 return label;
}
