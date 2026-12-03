// Caixa de comando SmartIA - gerado por gerar_caixa.py (mm)
T = 3.0; // espessura da chapa
explodir = 0; // ponha 20 para ver as pecas separadas
$fn = 48;

module frente() {
  translate(explodir*[0,-1,0]) multmatrix([[1,0,0,0],[0,0,1,0],[0,1,0,3.0],[0,0,0,1]])
  linear_extrude(height=T) difference() {
    polygon([[0, 0], [180.0, 0], [180.0, 78.0], [0, 78.0]]);
    translate([52.0,41.0]) offset(r=1.0) square([70.0,23.0], center=true);
    translate([14.5,25.5]) circle(r=1.6);
    translate([14.5,56.5]) circle(r=1.6);
    translate([89.5,25.5]) circle(r=1.6);
    translate([89.5,56.5]) circle(r=1.6);
    translate([112.0,57.0]) circle(r=2.6);
    translate([112.0,41.0]) circle(r=2.6);
    translate([112.0,25.0]) circle(r=2.6);
    translate([160.0,44.0]) circle(r=10.1);
  }
}
color("#2b2b2b") frente();

module fundo() {
  translate(explodir*[0,1,0]) multmatrix([[-1,0,0,180.0],[0,0,-1,136.0],[0,1,0,3.0],[0,0,0,1]])
  linear_extrude(height=T) difference() {
    polygon([[0, 0], [180.0, 0], [180.0, 78.0], [0, 78.0]]);
  }
}
color("#3a3a3a") fundo();

module lateral_esq() {
  translate(explodir*[-1,0,0]) multmatrix([[0,0,1,0],[-1,0,0,133.0],[0,1,0,3.0],[0,0,0,1]])
  linear_extrude(height=T) difference() {
    polygon([[0, 0], [130.0, 0], [130.0, 78.0], [0, 78.0]]);
  }
}
color("#333") lateral_esq();

module lateral_dir() {
  translate(explodir*[1,0,0]) multmatrix([[0,0,-1,180.0],[1,0,0,3.0],[0,1,0,3.0],[0,0,0,1]])
  linear_extrude(height=T) difference() {
    polygon([[0, 0], [130.0, 0], [130.0, 78.0], [0, 78.0]]);
  }
}
color("#333") lateral_dir();

module base() {
  translate(explodir*[0,0,-1]) multmatrix([[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]])
  linear_extrude(height=T) difference() {
    polygon([[0, 0], [180.0, 0], [180.0, 136.0], [0, 136.0]]);
  }
}
color("#444") base();

module tampa() {
  translate(explodir*[0,0,1]) multmatrix([[1,0,0,0],[0,1,0,0],[0,0,-1,84.0],[0,0,0,1]])
  linear_extrude(height=T) difference() {
    polygon([[0, 0], [180.0, 0], [180.0, 136.0], [0, 136.0]]);
  }
}
color("#2b2b2b") tampa();

// ── Pecas internas (so para conferir o espaco) ──
mostrar_pecas = true;
if (mostrar_pecas) {
  color("#1b5e9e") translate([12.0,76.6,13.0]) cube([68.6,53.4,1.6]); // UNO
  color("#9e9e9e") translate([5.8,114.69999999999999,14.6]) cube([16,12.1,10.9]); // USB
  color("#222") translate([10.2,79.89999999999999,14.6]) cube([13.7,8.9,11]); // P4
  for (f = [[14.0, 2.5], [15.3, 50.7], [66.1, 7.6], [66.1, 35.5]]) color("white") translate([12.0+f[0],76.6+f[1],3.0]) cylinder(r=2.5,h=10.0, $fn=6);
  color("#f5f5f5") translate([82,76,3]) cube([82.5,54.5,9.5]); // protoboard
  color("#263238") translate([96,89,12.5]) cube([55,28,1.6]); // ESP32
  color("#1565c0") translate([100,40,3]) cube([50,26,1.6]); // rele (placa)
  color("#0d47a1") translate([104,45,4.6]) cube([19,15.5,15.5]); // rele
  color("#2e7d32") translate([20,42,3]) cube([34,21,1.6]); // HX711
  color("#ff9800") for (i=[0:2]) translate([156,42+i*10,3]) cube([18,8,8]); // Wagos
  color("#111") translate([16.5,0,32]) cube([71,7,24]); // LCD moldura
  color("#2e7d32") translate([12,7,26]) cube([80,1.6,36]); // LCD placa
  color("#222") translate([20,8.6,40]) cube([42,12,19]); // modulo I2C
  color("#c62828") translate([160,-2,47]) rotate([-90,0,0]) cylinder(r=11,h=2); // botao
  color("#424242") translate([160,3,47]) rotate([-90,0,0]) cylinder(r=10,h=24);
  for (l = [[60,"#43a047"],[44,"#fbc02d"],[28,"#e53935"]]) color(l[1]) translate([112,-1,l[0]]) rotate([-90,0,0]) cylinder(r=2.5,h=9);
}
