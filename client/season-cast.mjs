import {cleanLook,defaultLook} from './appearance.mjs';
import {eyeColor} from './rig/simple-palette.mjs';
import {emblemPath} from './rig/emblems.mjs';

// Country and display names in the order A, B, d1…d7. Only the IDs are
// used to match an athlete to results when the player switches language.
const domestic={
 ko:['KOR','윤서하','백시온','문재율','정유주','차도원','이새봄','한도겸','권하진','신태림'],
 en:['USA','Mira Adler','Caleb Hayes','Finn Mercer','Lucy Lane','Andre Brooks','Iris Bell','Evan Price','Cora Lin','Theo Rafferty'],
 ja:['JPN','水野 杏','白石 律','西原 湊','森野 紬','星川 悠真','夏目 澪','有坂 翔','北原 佳乃','瀬戸 伊織'],
 'zh-Hans':['CHN','叶清禾','陆星泽','程亦航','沈安琪','徐子墨','夏知微','顾明远','方若云','苏一辰'],
 'zh-Hant':['TPE','許以晴','林宥辰','陳立軒','蔡品妤','江柏宇','鄭安柔','楊子謙','張語彤','吳俊廷'],
 th:['THA','ณิชา วรเมธ','ธันวา แสงชัย','กันต์ ศิริภัทร','พิมพ์ดาว จันทร์ใส','นนท์ ภูผา','มาลี พรสุข','เจตน์ วงศ์ดี','แพรว รุ่งอรุณ','ภูมิ เจริญผล'],
 vi:['VIE','Lê Ngọc Mai','Trần Minh Sơn','Vũ Duy Anh','Ngô Ánh Vy','Bùi Quang Huy','Đỗ Bảo Ngân','Phan Nhật Nam','Đào Thu Hà','Lý Hải Đăng'],
 id:['INA','Laras Anindya','Dimas Pranata','Ardi Wibowo','Citra Lestari','Raka Aditya','Nadia Ayu','Gilang Putra','Intan Maharani','Bayu Saputra'],
 'pt-BR':['BRA','Lia Farias','Caio Mota','Rui Neves','Luna Martins','Vítor Rocha','Iara Prado','Breno Teles','Ana Paiva','Heitor Luz'],
 es:['ESP','Inés Robles','Bruno Soler','Raúl Vega','Alba Moya','Leo Ríos','Celia Costa','Álex Vidal','Nora Gil','Martín Rubio'],
 fr:['FRA','Anaïs Verne','Nils Delaire','Hugo Valin','Manon Giraud','Axel Roussel','Zoé Forest','Léo Brunel','Alix Denis','Louis Perrot'],
 de:['GER','Lea Winter','Jona Kern','Felix Brück','Paula Ritter','Tom Vogt','Ida Ebert','Emil Falk','Mia Sommer','Max Berg'],
 it:['ITA','Nina Riva','Elia Marchetti','Luca Valli','Viola Monti','Enzo Greco','Sofia Conti','Teo Ricci','Lisa Rizzi','Dario Serra'],
 nl:['NED','Lotte Smit','Tijn van Dijk','Daan Visser','Isa Prins','Finn de Wit','Fien Bakker','Bram Vos','Linde Kok','Thijs Bos'],
 sv:['SWE','Maja Lund','Viggo Strand','Ebbe Berg','Alva Ek','Axel Öst','Linnea Holm','Nils Lind','Signe Dahl','Arvid Sjö'],
 fi:['FIN','Aino Haapa','Oskari Salo','Eeli Nurmi','Ella Laakso','Onni Ranta','Iida Pelto','Eero Lehto','Sini Aalto','Veeti Kivi'],
 cs:['CZE','Ema Tichá','Matěj Jaroš','Vít Růžička','Nela Veselá','Adam Kříž','Klára Bílá','Ondřej Vlček','Anna Zelená','Pavel Havel'],
 pl:['POL','Lena Zielińska','Filip Krawiec','Jan Mazur','Emilia Nowak','Adam Król','Iga Wójcik','Tomasz Lis','Maja Lewicka','Kamil Zając'],
 ru:['RUS','Алиса Ветрина','Лев Орлов','Илья Волков','Анна Миронова','Мирон Лапин','Софья Белова','Олег Зорин','Ева Рябова','Даниил Серов'],
 uk:['UKR','Марта Коваль','Тимур Мороз','Олесь Гнатюк','Дарина Бондар','Максим Олійник','Соломія Кравець','Данило Левчук','Злата Савчук','Остап Романюк']
};
const local=lang=>Object.hasOwn(domestic,lang)?domestic[lang]:domestic.en;

const look=(hair,hairColor,skinColor,topColor,details={})=>Object.freeze({
 ...defaultLook,hair,hairColor,skinColor,topColor,...details
});
const homeLooks=[
 look('bob','#734336','#ffcfab','#23bd9c',{top:'skating',bottom:'skirt',skirtColor:'#23bd9c',
  accentColor:'#fffcf5',emblem:'snowflake',bootColor:'#fffcf5'}),
 look('short','#272338','#d7996d','#ff4967',{top:'skating',bottom:'pants',emblem:'star',legBand:false}),
 look('short','#734336','#ffe5d2','#79bfdb'),
 look('pony','#272338','#f2b787','#ffb4d8',{top:'skating',emblem:'heart'}),
 look('short','#b46945','#ffcfab','#202846'),
 look('twins','#9360b4','#ffe5d2','#fffcf5',{accentColor:'#7784e9'}),
 look('short','#d7d6e6','#b97852','#7784e9'),
 look('bun','#272338','#ffcfab','#79bfdb',{top:'skating',emblem:'moon'}),
 look('bob','#734336','#d7996d','#ffcb60')
];
const visitors=[
 ['CAN','Maëlle Varenne',look('bun','#d7d6e6','#b97852','#202846',{top:'skating',bottom:'skirt',
  skirtColor:'#202846',emblem:'moon',bootColor:'#fffcf5'})],
 ['NOR','Emil Røvik',look('short','#f5c675','#ffe5d2','#7784e9')],
 ['JPN','Nagi Asakura',look('pony','#272338','#ffcfab','#79bfdb',{accentColor:'#ff4967'})],
 ['KAZ','Amir Saparov',look('short','#734336','#f2b787','#23bd9c')],
 ['SUI','Nina Gasser',look('bob','#b46945','#ffe5d2','#202846')],
 ['AUS','Milo Harvey',look('short','#272338','#93583f','#fffcf5')],
 ['FRA','Zoé Marot',look('twins','#e8849b','#ffcfab','#7784e9',{accentColor:'#fffcf5'})],
 ['FIN','Lauri Saari',look('short','#d7d6e6','#ffe5d2','#79bfdb')],
 ['MEX','Inés Duarte',look('pony','#734336','#d7996d','#ffb4d8',{top:'skating',emblem:'star'})]
];
const styles={a:'steady',b:'power',c:'allround'};
const athlete=(id,name,code,look)=>({id,name,code,look,style:styles[id]??null});

export function seasonField(chapter,lang){
 const [code,...names]=local(lang);
 const home=(index,abroad=false)=>athlete(index<2?'ab'[index]:'d'+(index-1),names[index],
  abroad?code:'',homeLooks[index]);
 if(chapter===1)return names.slice(2,6).map((_,i)=>home(i+2));
 if(chapter===2)return [home(0),...names.slice(2,8).map((_,i)=>home(i+2))];
 if(chapter===3)return names.map((_,i)=>home(i));
 if(chapter===4||chapter===5)return [home(0,true),home(1,true),
  ...visitors.map(([country,name,look],i)=>athlete(i?'i'+i:'c',name,country,look))];
 return [];
}

// Standings may show a whole field at once. Use flat silhouettes rather
// than constructing another 3D scene per row. The rig supplies the dyes,
// eye contrast and exact left-chest ornament.
export function portrait(source){
 const {hair,hairColor,skinColor,top,topColor,accentColor,emblem}=cleanLook(source);
 const tail='<path d="M20 18C11 8 3 16 4 27C5 36 5 39 2 44C13 43 14 34 13 28Q12 20 19 24Z"/>'+
  '<path d="M13 20L17 15" fill="none" stroke="'+accentColor+'" stroke-width="3.5"/>';
 const back={
  short:'',
  bob:'<path d="M13 26C13 3 51 3 51 26L52 45Q32 51 12 45Z"/>',
  bun:'<circle cx="34" cy="11" r="9"/>',
  pony:'<path d="M39 16C48 2 58 9 57 26Q56 41 61 44C42 44 50 26 41 21Z"/>'+
   '<path d="M43 12L49 18" fill="none" stroke="'+accentColor+'" stroke-width="4"/>',
  twins:tail+'<g transform="translate(64 0) scale(-1 1)">'+tail+'</g>'
 };
 const fringe=hair==='bob'?'M13 29C10 1 54 1 51 29L47 25L46 28H33L31 24L30 28H17L16 25Z':
  'M14 30C10 1 54 1 50 30L46 23Q39 28 32 22L34 27Q26 27 22 22L17 26Z';
 const halter=top==='sleeveless';
 const trim=halter?
  '<path fill="'+skinColor+'" d="M8 61Q10 49 25 46Q14 56 14 62ZM56 61Q54 49 39 46Q50 56 50 62Z"/>'+
  '<path fill="none" stroke="'+accentColor+'" stroke-width="1.5" d="M25 46Q14 56 14 62M39 46Q50 56 50 62M17 56Q29 61 43 63M17 59Q23 62 28 63"/>':
  top==='royal'?'<path fill="#17254e" opacity=".44" d="M23 47H41L45 50 42 63H22L19 50Z"/>'+
  '<path fill="none" stroke="'+accentColor+'" stroke-width="1.6" d="M22 63 19 50 23 47H41L45 50 42 63M24 59Q32 64 40 59"/>':'';
 const badge=top!=='shirt'&&emblem!=='none'?
  '<path fill="'+accentColor+'" transform="translate('+(top==='skating'?42:32)+' 56) scale(.18)" d="'+emblemPath(emblem)+'"/>':'';
 return '<svg class="seasonPortrait" viewBox="0 0 64 64" aria-hidden="true"><g stroke="none">'+
  '<g fill="'+hairColor+'">'+back[hair]+'<circle cx="32" cy="27" r="18"/></g>'+
  '<path fill="'+topColor+'" d="M8 61Q10 47 27 46H37Q54 47 56 61Q32 66 8 61Z"/>'+trim+badge+
  '<g fill="'+skinColor+'"><rect x="27" y="40" width="10" height="11" rx="4"/>'+
  '<ellipse cx="16" cy="32" rx="3" ry="3.5"/><ellipse cx="48" cy="32" rx="3" ry="3.5"/>'+
  '<ellipse cx="32" cy="29" rx="16.5" ry="17"/></g><path d="'+fringe+'" fill="'+hairColor+'"/>'+
  '<g fill="'+eyeColor(skinColor)+'"><ellipse cx="25.6" cy="32" rx="1.65" ry="2.55"/>'+
  '<ellipse cx="38.4" cy="32" rx="1.65" ry="2.55"/></g></g></svg>';
}
